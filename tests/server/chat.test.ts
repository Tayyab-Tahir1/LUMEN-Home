// No network: the OpenAI client is fully mocked. Verifies the deterministic offline path, the live
// tool-call → proposal path, model fallback resolution, and proposal confirm/reject.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, Command, Role } from '../../src/shared/contract';
import type { ApplyResult } from '../../src/sim/types';
import { commandFromToolCall, createChatService, deterministicAnswer, summaryFor, type ChatHost } from '../../src/server/chat';
import { silentLogger, type Logger } from '../../src/server/log';

const listMock = vi.fn();
const createMock = vi.fn();

vi.mock('openai', () => ({
  default: class MockOpenAI {
    models = { list: listMock };
    chat = { completions: { create: createMock } };
    constructor(_opts: { apiKey: string }) {}
  },
}));

function fakeHost(): ChatHost & { posted: ChatMessage[]; applyResult: ApplyResult; busyLog: boolean[] } {
  let log: ChatMessage[] = [];
  const busyLog: boolean[] = [];
  const applyCalls: Array<{ cmd: Command; role: Role }> = [];
  const host = {
    posted: log,
    applyResult: { ok: true } as ApplyResult,
    busyLog,
    context: () =>
      JSON.stringify({
        grid: 'up',
        batt: { soc: 62, mode: 'self' },
        pv_kW: 3.2,
        home_kW: 1.1,
        cur: 'EUR',
        autonomy_h: { asIs: 9, shed: 17, withEv: 40 },
        bill: { mtd: 42, projected: 88, savings: 12 },
      }),
    history: () => log,
    post: (msg: ChatMessage) => {
      log = [...log, msg];
      host.posted = log;
    },
    update: (id: string, patch: Partial<ChatMessage>) => {
      log = log.map((m) => (m.id === id ? { ...m, ...patch } : m));
      host.posted = log;
    },
    setBusy: (busy: boolean) => busyLog.push(busy),
    apply: (cmd: Command, role: Role): ApplyResult => {
      applyCalls.push({ cmd, role });
      return host.applyResult;
    },
  };
  return host as unknown as ChatHost & { posted: ChatMessage[]; applyResult: ApplyResult; busyLog: boolean[] };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('deterministicAnswer', () => {
  it('answers battery runtime from autonomy_h', () => {
    const text = deterministicAnswer('How long can we run on battery tonight?', { autonomy_h: { asIs: 9.2, shed: 17.4, withEv: 40.1 } });
    expect(text).toContain('9 h 12 min');
    expect(text).toContain('17 h 24 min');
  });

  it('answers the bill question from bill fields', () => {
    const text = deterministicAnswer('What will this month cost?', { cur: 'EUR', bill: { mtd: 42, projected: 88, savings: 12 } });
    expect(text).toContain('€42.00');
    expect(text).toContain('€88.00');
  });

  it('falls back to a state summary for anything else', () => {
    const text = deterministicAnswer('Tell me a joke', { batt: { soc: 55 }, pv_kW: 2, home_kW: 1, grid: 'up' });
    expect(text).toContain('55');
    expect(text).toContain('grid is connected');
  });

  it('treats "down (cause)" grid strings as an outage', () => {
    const text = deterministicAnswer('Why is the battery discharging?', { grid: 'down (storm)' });
    expect(text).toContain('grid is down');
  });
});

describe('commandFromToolCall', () => {
  it('builds setReserve from valid args', () => {
    expect(commandFromToolCall('setReserve', JSON.stringify({ pct: 130 }))).toEqual({ type: 'setReserve', pct: 100 });
  });
  it('rejects setReserve with a non-numeric pct', () => {
    expect(commandFromToolCall('setReserve', JSON.stringify({ pct: '30' }))).toBeNull();
  });
  it('builds setAppliance from valid args', () => {
    expect(commandFromToolCall('setAppliance', JSON.stringify({ id: 'sauna', override: 'on' }))).toEqual({
      type: 'setAppliance',
      id: 'sauna',
      override: 'on',
    });
  });
  it('rejects an unknown override', () => {
    expect(commandFromToolCall('setAppliance', JSON.stringify({ id: 'sauna', override: 'fast' }))).toBeNull();
  });
  it('builds boostEv with no args', () => {
    expect(commandFromToolCall('boostEv', '{}')).toEqual({ type: 'boostEv' });
  });
  it('returns null for an unknown tool name', () => {
    expect(commandFromToolCall('deleteEverything', '{}')).toBeNull();
  });
  it('returns null for malformed JSON', () => {
    expect(commandFromToolCall('setReserve', '{not json')).toBeNull();
  });
  it('clamps the V2H floor to the engine range 10–90 %', () => {
    expect(commandFromToolCall('setEv', JSON.stringify({ v2hFloor_pct: 0 }))).toEqual({ type: 'setEv', v2hFloor_pct: 10 });
    expect(commandFromToolCall('setEv', JSON.stringify({ v2hFloor_pct: 100 }))).toEqual({ type: 'setEv', v2hFloor_pct: 90 });
    expect(commandFromToolCall('setEv', JSON.stringify({ v2hFloor_pct: 35 }))).toEqual({ type: 'setEv', v2hFloor_pct: 35 });
  });
});

describe('summaryFor', () => {
  it('describes setStormGuard in brand voice', () => {
    expect(summaryFor({ type: 'setStormGuard', enabled: true })).toBe('Turn on Storm Guard pre-charging.');
  });
});

describe('createChatService', () => {
  const originalKey = process.env.OPENAI_API_KEY;
  const originalModel = process.env.OPENAI_MODEL;

  beforeEach(() => {
    listMock.mockReset();
    createMock.mockReset();
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = originalModel;
  });

  it('answers deterministically offline (no API key) and never toggles busy', async () => {
    delete process.env.OPENAI_API_KEY;
    const service = createChatService();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'How long can we run on battery tonight?' }, host);
    expect(host.posted).toHaveLength(2);
    expect(host.posted[0]).toMatchObject({ from: 'user', text: expect.stringContaining('battery') });
    expect(host.posted[1]!.from).toBe('lumen');
    expect(host.posted[1]!.text).toContain('h');
    expect(host.busyLog).toEqual([]);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('posts a plain-text answer from the live model and toggles busy true→false', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
    createMock.mockResolvedValue({ choices: [{ message: { content: 'The house can run about 9 hours as it is.' } }] });
    const service = createChatService();
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'How long on battery?' }, host);
    expect(host.posted[1]).toMatchObject({ from: 'lumen', text: 'The house can run about 9 hours as it is.' });
    expect(host.posted[1]!.proposal).toBeUndefined();
    expect(host.busyLog).toEqual([true, false]);
  });

  it('turns a tool call into a pending proposal, never applying it directly', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
    createMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: "I'll raise the reserve.",
            tool_calls: [{ type: 'function', function: { name: 'setReserve', arguments: JSON.stringify({ pct: 40 }) } }],
          },
        },
      ],
    });
    const service = createChatService();
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'Raise the reserve to 40%' }, host);
    const reply = host.posted[1]!;
    expect(reply.proposal).toMatchObject({ status: 'pending', cmd: { type: 'setReserve', pct: 40 } });
  });

  it('uses a lead-in fallback — not a duplicate of the proposal summary — when the model returns empty text with a tool call', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
    createMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: '',
            tool_calls: [{ type: 'function', function: { name: 'setReserve', arguments: JSON.stringify({ pct: 40 }) } }],
          },
        },
      ],
    });
    const service = createChatService();
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'Raise the reserve to 40%' }, host);
    const reply = host.posted[1]!;
    expect(reply.text).toBe('I can do that — check the change below and confirm.');
    expect(reply.proposal?.summary).toBe(summaryFor({ type: 'setReserve', pct: 40 }));
    expect(reply.text).not.toBe(reply.proposal?.summary);
  });

  it('keeps the "no answer" fallback when the model returns empty text and no tool call', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
    createMock.mockResolvedValue({ choices: [{ message: { content: '' } }] });
    const service = createChatService();
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'hi' }, host);
    const reply = host.posted[1]!;
    expect(reply.text).toBe("I couldn't find an answer for that — try asking another way.");
    expect(reply.proposal).toBeUndefined();
  });

  it('falls back to a deterministic answer when the live call fails, and still resets busy', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
    createMock.mockRejectedValue(new Error('network down'));
    const service = createChatService(silentLogger); // M1 logging itself is asserted in its own test below
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'What will this month cost?' }, host);
    expect(host.posted[1]!.from).toBe('lumen');
    expect(host.posted[1]!.text.length).toBeGreaterThan(0);
    expect(host.busyLog).toEqual([true, false]);
  });

  it('resolves to a fallback model when the preferred one is unavailable', async () => {
    process.env.OPENAI_API_KEY = 'test-key';
    process.env.OPENAI_MODEL = 'gpt-6-luna';
    listMock.mockReturnValue([{ id: 'gpt-4.1-mini' }]); // preferred model not present
    createMock.mockResolvedValue({ choices: [{ message: { content: 'ok' } }] });
    const service = createChatService();
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'hi' }, host);
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ model: 'gpt-4.1-mini' }), expect.anything());
  });

  it('resolveProposal accept applies the command and marks it accepted', () => {
    const service = createChatService();
    const host = fakeHost();
    host.post({
      id: 'm1',
      ts_ms: 1,
      from: 'lumen',
      text: 'Raise reserve?',
      proposal: { id: 'p1', cmd: { type: 'setReserve', pct: 40 }, summary: 'Set the battery reserve to 40 %.', status: 'pending' },
    });
    const res = service.resolveProposal('p1', true, 'desktop', 'c1', host);
    expect(res).toEqual({ ok: true });
    expect(host.posted[0]!.proposal?.status).toBe('accepted');
  });

  it('resolveProposal reject marks it rejected without applying', () => {
    const service = createChatService();
    const host = fakeHost();
    let applied = false;
    host.apply = (() => {
      applied = true;
      return { ok: true };
    }) as ChatHost['apply'];
    host.post({
      id: 'm1',
      ts_ms: 1,
      from: 'lumen',
      text: 'Boost EV?',
      proposal: { id: 'p2', cmd: { type: 'boostEv' }, summary: 'Boost-charge the EV now at full power.', status: 'pending' },
    });
    const res = service.resolveProposal('p2', false, 'desktop', 'c1', host);
    expect(res).toEqual({ ok: true });
    expect(host.posted[0]!.proposal?.status).toBe('rejected');
    expect(applied).toBe(false);
  });

  it('resolveProposal errors when the proposal is unknown', () => {
    const service = createChatService();
    const host = fakeHost();
    const res = service.resolveProposal('missing', true, 'desktop', 'c1', host);
    expect(res).toMatchObject({ ok: false, code: 'invalid' });
  });

  // H1: a proposal is bound to the client whose `ask()` produced it — another client (e.g. an audience phone)
  // must not be able to resolve it, but the operator console may always override.
  describe('resolveProposal ownership (H1)', () => {
    // Ownership is tracked per `createChatService()` instance, so the SAME instance that created the proposal
    // (via `ask()`) must be the one `resolveProposal` is called on — a fresh instance has no record of it.
    async function proposalFromAsker(
      clientId: string,
    ): Promise<{ service: ReturnType<typeof createChatService>; host: ReturnType<typeof fakeHost>; proposalId: string }> {
      process.env.OPENAI_API_KEY = 'test-key';
      listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
      createMock.mockResolvedValue({
        choices: [
          {
            message: {
              content: "I'll raise the reserve.",
              tool_calls: [{ type: 'function', function: { name: 'setReserve', arguments: JSON.stringify({ pct: 40 }) } }],
            },
          },
        ],
      });
      const service = createChatService();
      await flush();
      const host = fakeHost();
      await service.ask({ clientId, role: 'desktop', id: 'q1', text: 'Raise the reserve to 40%' }, host);
      return { service, host, proposalId: host.posted[1]!.proposal!.id };
    }

    it('rejects a different client trying to resolve someone else\'s proposal', async () => {
      const { service, host, proposalId } = await proposalFromAsker('asker');
      const res = service.resolveProposal(proposalId, true, 'desktop', 'someone-else', host);
      expect(res).toMatchObject({ ok: false, code: 'forbidden' });
      expect(host.posted[1]!.proposal?.status).toBe('pending'); // untouched
    });

    it('applies the command when the same client that asked resolves it', async () => {
      const { service, host, proposalId } = await proposalFromAsker('asker');
      const res = service.resolveProposal(proposalId, true, 'desktop', 'asker', host);
      expect(res).toEqual({ ok: true });
      expect(host.posted[1]!.proposal?.status).toBe('accepted');
    });

    it('lets the console role resolve any client\'s proposal (operator override)', async () => {
      const { service, host, proposalId } = await proposalFromAsker('asker');
      const res = service.resolveProposal(proposalId, true, 'console', 'operator-console', host);
      expect(res).toEqual({ ok: true });
      expect(host.posted[1]!.proposal?.status).toBe('accepted');
    });
  });

  // M1: the operator needs to know an OpenAI call failed (message + model), and the key must never appear.
  it('logs the OpenAI error message and model on failure, and never logs the API key (M1)', async () => {
    process.env.OPENAI_API_KEY = 'sk-super-secret-test-key';
    process.env.OPENAI_MODEL = 'gpt-6-luna';
    listMock.mockReturnValue([{ id: 'gpt-6-luna' }]);
    createMock.mockRejectedValue(new Error('429 rate limit reached for sk-super-secret-test-key'));
    const errors: string[] = [];
    const fakeLog: Logger = { info: () => undefined, warn: () => undefined, error: (m) => errors.push(m), block: () => undefined };
    const service = createChatService(fakeLog);
    await flush();
    const host = fakeHost();
    await service.ask({ clientId: 'c1', role: 'desktop', id: 'q1', text: 'What will this month cost?' }, host);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('429 rate limit');
    expect(errors[0]).toContain('gpt-6-luna');
    expect(errors[0]).not.toContain('sk-super-secret-test-key');
    // Still answers the customer deterministically.
    expect(host.posted[1]!.text.length).toBeGreaterThan(0);
  });
});
