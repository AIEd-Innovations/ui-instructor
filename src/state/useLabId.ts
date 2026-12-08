import { useSyncExternalStore } from 'react';
import { getLabId, subscribeLab } from './labSelection';

export function useLabId() {
  return useSyncExternalStore(subscribeLab, getLabId);
}
