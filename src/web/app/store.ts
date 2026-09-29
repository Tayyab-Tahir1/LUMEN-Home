// Live state shared by every surface. One WebSocket (./ws.ts) feeds it; components read slices with selectors.
import { create } from 'zustand';
import type {
  ClientInfo,
  Role,
  ServerMessage,
  SimSlowState,
  SimSnapshot,
  StoryStatus,
} from '../../shared/contract';

export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'closed';

export interface LiveError {
  code: Extract<ServerMessage, { t: 'error' }>['code'];
  message: string;
  id?: string;
  at: number;
}

export interface LiveState {
  status: ConnectionStatus;
  role: Role | null;
  clientId: string | null;
  snap: SimSnapshot | null;
  slow: SimSlowState | null;
  clients: ClientInfo[];
  story: StoryStatus | null;
  chatBusy: boolean;
  lastError: LiveError | null;
  /** Wall time (ms) the latest snapshot arrived — for interpolation between 4 Hz frames. */
  lastSnapAt: number;
  /** Wall time (ms) the grid last came back, for the 60 s "restored" state. */
  restoredAt: number | null;
}

export const initialLiveState: LiveState = {
  status: 'idle',
  role: null,
  clientId: null,
  snap: null,
  slow: null,
  clients: [],
  story: null,
  chatBusy: false,
  lastError: null,
  lastSnapAt: 0,
  restoredAt: null,
};

export const useLive = create<LiveState>()(() => initialLiveState);

function withSnap(state: LiveState, snap: SimSnapshot, now: number): Partial<LiveState> {
  const wasDown = state.snap !== null && !state.snap.grid.up;
  return { snap, lastSnapAt: now, ...(wasDown && snap.grid.up ? { restoredAt: now } : {}) };
}

/** Pure reducer from a server message to a state patch (unit-tested). */
export function reduceServerMessage(state: LiveState, msg: ServerMessage, now: number): Partial<LiveState> {
  switch (msg.t) {
    case 'welcome':
      return { ...withSnap(state, msg.snap, now), clientId: msg.clientId, slow: msg.slow, lastError: null };
    case 'snap':
      return withSnap(state, msg.snap, now);
    case 'slow':
      return state.slow ? { slow: { ...state.slow, ...msg.parts, rev: msg.rev } } : {};
    case 'clients':
      return { clients: msg.clients };
    case 'story':
      return { story: msg.status };
    case 'chatBusy':
      return { chatBusy: msg.busy };
    case 'error':
      return { lastError: { code: msg.code, message: msg.message, ...(msg.id ? { id: msg.id } : {}), at: now } };
    case 'ack':
    case 'pong':
      return {};
  }
}

// Convenience selectors
export const useSnap = (): SimSnapshot | null => useLive((s) => s.snap);
export const useSlow = (): SimSlowState | null => useLive((s) => s.slow);
export const useConnection = (): ConnectionStatus => useLive((s) => s.status);
