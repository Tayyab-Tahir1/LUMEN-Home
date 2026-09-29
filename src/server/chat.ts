// "Ask Lumen" — OpenAI-backed assistant with confirmed action proposals and a deterministic offline fallback.
// The API key lives only in process.env (loaded from .env.local), never logged/printed/sent to a client — only the resolved model name is observable.
import OpenAI from 'openai';
import type { ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions';
import type { ActionProposal, ChatMessage, Command, Role, Strategy, UserCommand } from '../shared/contract';
import { formatDuration, formatKw, formatMoney } from '../shared/format';
import type { ApplyResult } from '../sim/types';
import { consoleLogger, type Logger } from './log';

export interface ChatHost {
  /** `sim.chatContext()` — compact JSON summary of the home right now. */
  context(): string;
  /** Server-owned chat history (newest last, ≤ 30). */
  history(): ChatMessage[];
  /** Append a message and broadcast the `chat` slow section. */
  post(msg: ChatMessage): void;
  /** Patch an existing message (e.g. a proposal's status) and broadcast. */
  update(id: string, patch: Partial<ChatMessage>): void;
  /** Broadcast `{ t: 'chatBusy', busy }`. */
  setBusy(busy: boolean): void;
  /** Apply a command with the given role through the simulation. */
  apply(cmd: Command, role: Role): ApplyResult;
}

export interface ChatRequest {
  clientId: string;
  role: Role;
  id: string;
  text: string;
}

export interface ChatService {
  ask(req: ChatRequest, host: ChatHost): Promise<void>;
  /** Only the asking `clientId` or the console role may resolve a given proposal (H1). */
  resolveProposal(proposalId: string, accept: boolean, role: Role, clientId: string, host: ChatHost): ApplyResult;
}

const DEFAULT_MODEL = 'gpt-6-luna';
const FALLBACK_MODELS = ['gpt-6-luna', 'gpt-5.6-luna', 'gpt-4.1-mini'] as const;
const MODEL_CHECK_TIMEOUT_MS = 8000;
const CHAT_REQUEST_TIMEOUT_MS = 15_000;
const HISTORY_TURNS = 8;

// ---- deterministic offline / fallback answers (never demo/mock language; whatever OpenAI can't do, this does) ----

// Mirrors src/sim/snapshot.ts `chatContext()` (SPEC §2: time, prices, SoCs, plan, autonomy, bill, last 5
// decisions). Every field is optional and narrowed defensively, so a future field rename degrades to the
// generic fallback below rather than throwing.
interface ChatContext {
  time?: string;
  city?: string;
  cur?: 'EUR' | 'UAH';
  weather?: string;
  /** 'up' or 'down (<cause>)'. */
  grid?: string;
  price?: { now?: number; min12h?: number; max12h?: number; export?: number };
  pv_kW?: number;
  home_kW?: number;
  batt?: { soc?: number; mode?: string };
  ev?: { plugged?: boolean; soc?: number; target?: number; mode?: string };
  plan?: string[];
  strategy?: string;
  autonomy_h?: { asIs?: number; shed?: number; withEv?: number; goal?: string };
  bill?: { mtd?: number; projected?: number; savings?: number } | null;
  decisions?: string[];
}

function parseContext(raw: string): ChatContext {
  try {
    return JSON.parse(raw) as ChatContext;
  } catch {
    return {};
  }
}

const gridDown = (ctx: ChatContext): boolean => ctx.grid?.startsWith('down') ?? false;

/** Answers the common questions straight from the live state summary; always returns something plausible. */
export function deterministicAnswer(question: string, ctx: ChatContext): string {
  const q = question.toLowerCase();
  const currency = ctx.cur ?? 'EUR';

  if (/batt|outage|blackout|power cut/.test(q) && /(how long|last|runtime)/.test(q)) {
    const { asIs, shed, withEv } = ctx.autonomy_h ?? {};
    if (asIs === undefined) return "I don't have a live autonomy number right now — the Backup page has the current estimate.";
    let out = `Right now the house can run ${formatDuration(asIs)} on the battery as it is.`;
    if (shed !== undefined) out += ` Smart shedding stretches that to ${formatDuration(shed)}.`;
    if (withEv !== undefined) out += ` With the car plugged in as backup, ${formatDuration(withEv)}.`;
    return out;
  }
  if (/why/.test(q) && /(charg|discharg|batt)/.test(q)) {
    if (gridDown(ctx)) return 'The grid is down, so the battery is carrying the house — that is what it is for.';
    if (ctx.pv_kW !== undefined && ctx.home_kW !== undefined && ctx.pv_kW > ctx.home_kW) {
      return `Solar is producing ${formatKw(ctx.pv_kW)} against ${formatKw(ctx.home_kW)} of load, so the surplus is charging the battery.`;
    }
    return ctx.home_kW !== undefined
      ? `The battery is covering part of the ${formatKw(ctx.home_kW)} load because it is cheaper than importing right now.`
      : 'The battery is covering part of the load because it is cheaper than importing right now.';
  }
  if (/(bill|cost|pay|spend)/.test(q)) {
    if (!ctx.bill) return "I don't have a live bill projection right now — check the Bill page.";
    const { mtd, projected, savings } = ctx.bill;
    let out = mtd !== undefined ? `You have spent ${formatMoney(mtd, currency)} this month so far.` : '';
    if (projected !== undefined) out += ` On track for about ${formatMoney(projected, currency)} by the end of the month.`;
    if (savings !== undefined && savings > 0) out += ` That is ${formatMoney(savings, currency)} less than without Lumen.`;
    return out.trim() || "I don't have a live bill projection right now.";
  }
  if (/(outage|blackout|power cut)/.test(q) && /(what|should|do)/.test(q)) {
    return gridDown(ctx)
      ? 'The grid is down and the important things are already on. No action needed — Lumen is managing the battery and shedding non-essential loads automatically.'
      : "If the grid goes down, Lumen keeps critical and essential loads running and sheds comfort loads automatically. You don't need to do anything.";
  }
  if (/(ev|car)/.test(q) && /charg/.test(q) && /(when|best time)/.test(q)) {
    const evDecision = ctx.decisions?.find((d) => /charg/i.test(d));
    return evDecision
      ? `${evDecision}. That is the cheapest window Lumen found in the next day.`
      : 'Lumen schedules EV charging for the cheapest hours before your departure time — usually overnight.';
  }
  const gridText = gridDown(ctx) ? 'The grid is down and the battery is carrying the house.' : 'The grid is connected.';
  return `Battery at ${ctx.batt?.soc ?? '–'} %, solar ${ctx.pv_kW ?? '–'} kW, home using ${ctx.home_kW ?? '–'} kW. ${gridText}`;
}

// ---- whitelisted actions: OpenAI tool calls → ActionProposal (never applied until the user confirms) ----

const TOOLS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'setReserve',
      description: "Change the battery's reserve floor (the % of capacity Lumen never discharges below while the grid is up).",
      parameters: {
        type: 'object',
        properties: { pct: { type: 'number', minimum: 0, maximum: 100, description: 'Reserve percentage, 0-100.' } },
        required: ['pct'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setStrategy',
      description: 'Change how Lumen runs the battery and EV: smart (cost-optimised), self (self-consumption only), or backup (battery held full).',
      parameters: {
        type: 'object',
        properties: { strategy: { type: 'string', enum: ['smart', 'self', 'backup'] } },
        required: ['strategy'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setEv',
      description: 'Change EV charging settings: target charge %, V2H (vehicle-to-home backup) on/off, or the floor V2H will not go below.',
      parameters: {
        type: 'object',
        properties: {
          target_pct: { type: 'number', minimum: 0, maximum: 100 },
          v2hEnabled: { type: 'boolean' },
          v2hFloor_pct: { type: 'number', minimum: 10, maximum: 90 },
          departure_hhmm: { type: 'string', description: '24h HH:MM departure time.' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setAppliance',
      description: 'Override one appliance: auto (Lumen decides), on, off, or protect (never shed, even in an outage).',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Appliance id, e.g. sauna, dishwasher, space_heat, dhw, cooking.' },
          override: { type: 'string', enum: ['auto', 'on', 'off', 'protect'] },
        },
        required: ['id', 'override'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setShedGoal',
      description: 'Change the goal an outage load-shedding plan targets: sunrise, restore (grid ETA), or max (72 h).',
      parameters: {
        type: 'object',
        properties: { goal: { type: 'string', enum: ['sunrise', 'restore', 'max'] } },
        required: ['goal'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setStormGuard',
      description: 'Turn Storm Guard pre-charging on or off for forecast storms and scheduled outages.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'boostEv',
      description: 'Immediately charge the EV at full power from the grid, ignoring price and schedule, for an urgent trip.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
];

const STRATEGIES = new Set(['smart', 'self', 'backup']);
const OVERRIDES = new Set(['auto', 'on', 'off', 'protect']);
const SHED_GOALS = new Set(['sunrise', 'restore', 'max']);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Turns one OpenAI function-call into the matching (whitelisted) UserCommand, or null if malformed. */
export function commandFromToolCall(name: string, argsJson: string): UserCommand | null {
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(argsJson || '{}') as Record<string, unknown>;
  } catch {
    return null;
  }
  switch (name) {
    case 'setReserve':
      return typeof args.pct === 'number' ? { type: 'setReserve', pct: clamp(args.pct, 0, 100) } : null;
    case 'setStrategy':
      return typeof args.strategy === 'string' && STRATEGIES.has(args.strategy)
        ? { type: 'setStrategy', strategy: args.strategy as Strategy }
        : null;
    case 'setEv': {
      const cmd: Extract<UserCommand, { type: 'setEv' }> = { type: 'setEv' };
      if (typeof args.target_pct === 'number') cmd.target_pct = clamp(args.target_pct, 0, 100);
      if (typeof args.v2hEnabled === 'boolean') cmd.v2hEnabled = args.v2hEnabled;
      if (typeof args.v2hFloor_pct === 'number') cmd.v2hFloor_pct = clamp(args.v2hFloor_pct, 10, 90); // engine range
      if (typeof args.departure_hhmm === 'string') cmd.departure_hhmm = args.departure_hhmm;
      return Object.keys(cmd).length > 1 ? cmd : null;
    }
    case 'setAppliance':
      return typeof args.id === 'string' && typeof args.override === 'string' && OVERRIDES.has(args.override)
        ? { type: 'setAppliance', id: args.id, override: args.override as 'auto' | 'on' | 'off' | 'protect' }
        : null;
    case 'setShedGoal':
      return typeof args.goal === 'string' && SHED_GOALS.has(args.goal)
        ? { type: 'setShedGoal', goal: args.goal as 'sunrise' | 'restore' | 'max' }
        : null;
    case 'setStormGuard':
      return typeof args.enabled === 'boolean' ? { type: 'setStormGuard', enabled: args.enabled } : null;
    case 'boostEv':
      return { type: 'boostEv' };
    default:
      return null;
  }
}

/** Short, brand-voice description of a proposed command, shown on the confirm card. */
export function summaryFor(cmd: UserCommand): string {
  switch (cmd.type) {
    case 'setReserve':
      return `Set the battery reserve to ${cmd.pct} %.`;
    case 'setStrategy':
      return `Switch Lumen to ${cmd.strategy} mode.`;
    case 'setEv': {
      const parts: string[] = [];
      if (cmd.target_pct !== undefined) parts.push(`charge target ${cmd.target_pct} %`);
      if (cmd.v2hEnabled !== undefined) parts.push(cmd.v2hEnabled ? 'enable V2H backup' : 'disable V2H backup');
      if (cmd.v2hFloor_pct !== undefined) parts.push(`V2H floor ${cmd.v2hFloor_pct} %`);
      if (cmd.departure_hhmm !== undefined) parts.push(`departure ${cmd.departure_hhmm}`);
      return `Update the EV: ${parts.join(', ') || 'no change'}.`;
    }
    case 'setAppliance':
      return `Set ${cmd.id} to ${cmd.override}.`;
    case 'setShedGoal':
      return `Set the outage shedding goal to ${cmd.goal}.`;
    case 'setStormGuard':
      return `${cmd.enabled ? 'Turn on' : 'Turn off'} Storm Guard pre-charging.`;
    case 'boostEv':
      return 'Boost-charge the EV now at full power.';
    default:
      return 'Apply this change.';
  }
}

function systemPrompt(context: string): string {
  return [
    'You are Lumen, the calm, competent energy assistant built into a home solar + battery + EV system.',
    'Voice: short sentences, plain language, real numbers with units, no jargon, no exclamation marks, no emoji.',
    'Use the local currency and 24-hour time already present in the data below, with a decimal point.',
    'Never use the words demo, mock, synthetic, simulated, illustrative or fake — this is the household\'s real home.',
    'When a change would clearly help (reserve, strategy, EV target/V2H, an appliance override, shed goal, Storm',
    'Guard, or an urgent EV boost), call the matching tool instead of describing the change in words; the user',
    'confirms it before anything happens. Only call a tool when the user is asking for or would welcome an action.',
    'Answer in 1-3 sentences unless the question needs a short list.',
    '',
    `Current state of the house (JSON): ${context}`,
  ].join('\n');
}

async function resolveModel(client: OpenAI, preferred: string): Promise<string> {
  const ids = new Set<string>();
  for await (const m of client.models.list({ timeout: MODEL_CHECK_TIMEOUT_MS })) ids.add(m.id);
  if (ids.has(preferred)) return preferred;
  for (const candidate of FALLBACK_MODELS) if (ids.has(candidate)) return candidate;
  return preferred;
}

interface CompletionResult {
  text: string;
  proposalCmd?: UserCommand;
}

async function callOpenAI(client: OpenAI, model: string, context: string, history: ChatMessage[]): Promise<CompletionResult> {
  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt(context) },
    ...history.slice(-HISTORY_TURNS).map(
      (m): ChatCompletionMessageParam => ({ role: m.from === 'user' ? 'user' : 'assistant', content: m.text }),
    ),
  ];
  const completion = await client.chat.completions.create(
    // gpt-6-luna is a reasoning model: `max_completion_tokens` (not the deprecated `max_tokens`) must cover its
    // hidden reasoning tokens too, or the answer comes back empty; `reasoning_effort: 'none'` is required
    // whenever `tools` is present — the API rejects function tools together with reasoning otherwise.
    { model, messages, tools: TOOLS, tool_choice: 'auto', max_completion_tokens: 700, reasoning_effort: 'none' },
    { timeout: CHAT_REQUEST_TIMEOUT_MS },
  );
  const message = completion.choices[0]?.message;
  if (!message) throw new Error('Empty response from the assistant');
  const call = message.tool_calls?.find((t) => t.type === 'function');
  const cmd = call?.type === 'function' ? commandFromToolCall(call.function.name, call.function.arguments) : null;
  const text = message.content?.trim();
  // Empty text with a tool call: the proposal card below already shows summaryFor(cmd) — reusing it here would
  // print the same sentence twice, so this is a lead-in instead of a restatement.
  return {
    text: text || (cmd ? 'I can do that — check the change below and confirm.' : "I couldn't find an answer for that — try asking another way."),
    proposalCmd: cmd ?? undefined,
  };
}

export function createChatService(log: Logger = consoleLogger): ChatService {
  let seq = 0;
  const nextId = (): string => `m-${Date.now().toString(36)}-${(seq++).toString(36)}`;
  // H1: proposal id → the clientId whose `ask()` produced it; cleared once resolved.
  const proposalOwners = new Map<string, string>();

  const apiKey = process.env.OPENAI_API_KEY;
  const client = apiKey ? new OpenAI({ apiKey }) : null;
  // M1: strips the literal key from any OpenAI error text before logging (only ever `err.message`, never headers/bodies).
  const redactKey = (text: string): string => (apiKey ? text.split(apiKey).join('[redacted]') : text);
  let resolvedModel = process.env.OPENAI_MODEL ?? DEFAULT_MODEL;
  if (client) {
    // Non-blocking: chat works immediately with the configured model name; this only upgrades once confirmed.
    void resolveModel(client, resolvedModel)
      .then((m) => (resolvedModel = m))
      .catch(() => undefined);
  }

  return {
    async ask(req, host) {
      host.post({ id: nextId(), ts_ms: Date.now(), from: 'user', text: req.text });
      const context = host.context();
      if (!client) {
        host.post({ id: nextId(), ts_ms: Date.now(), from: 'lumen', text: deterministicAnswer(req.text, parseContext(context)) });
        return;
      }
      host.setBusy(true);
      try {
        const { text, proposalCmd } = await callOpenAI(client, resolvedModel, context, host.history());
        const proposal: ActionProposal | undefined = proposalCmd
          ? { id: nextId(), cmd: proposalCmd, summary: summaryFor(proposalCmd), status: 'pending' }
          : undefined;
        if (proposal) proposalOwners.set(proposal.id, req.clientId);
        host.post({ id: nextId(), ts_ms: Date.now(), from: 'lumen', text, ...(proposal ? { proposal } : {}) });
      } catch (err) {
        // Offline/no key/rate-limited/model error: the customer sees a good answer; M1 logs it for the operator.
        const detail = redactKey(err instanceof Error ? err.message : String(err));
        log.error(`Ask Lumen: OpenAI error (${detail}) — model ${resolvedModel} — answered offline`);
        host.post({ id: nextId(), ts_ms: Date.now(), from: 'lumen', text: deterministicAnswer(req.text, parseContext(context)) });
      } finally {
        host.setBusy(false);
      }
    },
    resolveProposal(proposalId, accept, role, clientId, host) {
      const msg = host.history().find((m) => m.proposal?.id === proposalId);
      if (!msg?.proposal || msg.proposal.status !== 'pending') {
        return { ok: false, code: 'invalid', message: 'That suggestion is no longer available' };
      }
      // H1: console may override; otherwise only the asking client may resolve it. An untracked owner (a
      // proposal never created via `ask()`, e.g. test-seeded) is allowed through rather than denied.
      const owner = proposalOwners.get(proposalId);
      if (role !== 'console' && owner !== undefined && owner !== clientId) {
        return { ok: false, code: 'forbidden', message: 'Only the person who asked can act on this' };
      }
      proposalOwners.delete(proposalId);
      if (!accept) {
        host.update(msg.id, { proposal: { ...msg.proposal, status: 'rejected' } });
        return { ok: true };
      }
      const res = host.apply(msg.proposal.cmd, role);
      if (res.ok) host.update(msg.id, { proposal: { ...msg.proposal, status: 'accepted' } });
      return res;
    },
  };
}
