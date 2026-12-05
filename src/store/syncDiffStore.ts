import { create } from 'zustand';
import type { SyncDiff } from '@/services/syncDiff';

interface SyncDiffState {
  diff: SyncDiff | null;
  cloudUsername: string | null;
  busy: boolean;
  open: (diff: SyncDiff, cloudUsername: string) => void;
  close: () => void;
  setBusy: (busy: boolean) => void;
}

const useSyncDiffStore = create<SyncDiffState>((set) => ({
  diff: null,
  cloudUsername: null,
  busy: false,
  open: (diff, cloudUsername) => set({ diff, cloudUsername, busy: false }),
  close: () => set({ diff: null, cloudUsername: null, busy: false }),
  setBusy: (busy) => set({ busy }),
}));

export default useSyncDiffStore;
