'use client';

import type { Step } from '@/types/visual-script';

export function useNarration(
  _scriptId: string,
  _approachId: string,
  _stepIndex: number,
  captionSeed: string,
  _state: Step['state'],
) {
  return { caption: captionSeed, loading: false };
}
