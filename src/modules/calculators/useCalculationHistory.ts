import { useCallback, useEffect, useRef, useState } from 'react';
import type { Result } from './model/evaluate';
import { calculationService } from './model/calculationService';
import type { CalculatorId, Inputs } from './model/catalog';

type Status = 'pending' | 'saving' | 'saved' | 'failed';
type Draft = { key: string; inputs: Inputs; precision: number; requestId: string; status: Status };

export function useCalculationHistory(id: CalculatorId) {
  const current = useRef<Draft | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const mounted = useRef(false);
  const [serverResult, setServerResult] = useState<Result | null>(null);
  const [saveState, setSaveState] = useState<Status | 'idle'>('idle');
  const [storageError, setStorageError] = useState<string | null>(null);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const draft = current.current;
    if (!draft || draft.status !== 'pending') return;
    draft.status = 'saving';
    if (mounted.current) setSaveState('saving');
    void calculationService.run(id, draft.inputs, draft.precision, draft.requestId).then(record => {
      draft.status = 'saved';
      if (mounted.current && current.current === draft) {
        setServerResult(record.result);
        setSaveState('saved');
        setStorageError(null);
      }
    }).catch((error: unknown) => {
      draft.status = 'failed';
      if (mounted.current && current.current === draft) {
        setSaveState('failed');
        setStorageError(error instanceof Error ? error.message : 'Не удалось сохранить расчёт.');
      }
    });
  }, [id]);

  useEffect(() => {
    mounted.current = true;
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const record = useCallback((inputs: Inputs, precision: number, immediately = false) => {
    const key = JSON.stringify([inputs, precision]);
    const prior = current.current;
    if (prior?.key === key && (prior.status === 'saved' || prior.status === 'saving')) return;
    current.current = { key, inputs, precision, requestId: prior?.key === key ? prior.requestId : crypto.randomUUID(), status: 'pending' };
    setServerResult(null);
    setSaveState('pending');
    setStorageError(null);
    window.clearTimeout(timer.current);
    if (immediately) flush();
    else timer.current = window.setTimeout(flush, 650);
  }, [flush]);

  const restored = useCallback((inputs: Inputs, precision: number) => {
    flush();
    current.current = { key: JSON.stringify([inputs, precision]), inputs, precision, requestId: crypto.randomUUID(), status: 'saved' };
    setServerResult(null);
    setSaveState('saved');
    setStorageError(null);
  }, [flush]);

  const invalidate = useCallback(() => {
    window.clearTimeout(timer.current);
    current.current = null;
    setSaveState('idle');
    setServerResult(null);
    setStorageError(null);
  }, []);

  return { record, restored, invalidate, saveState, storageError, serverResult };
}
