export interface MicroTraceEntry {
  direction: 'host-to-child' | 'child-to-host' | 'bus';
  type: string;
  payload: unknown;
  createdAt: string;
}

const CAPACITY = 200;
const buffer: MicroTraceEntry[] = [];

export function recordMicroTrace(
  direction: MicroTraceEntry['direction'],
  type: string,
  payload: unknown,
) {
  buffer.push({
    direction,
    type,
    payload,
    createdAt: new Date().toISOString(),
  });
  if (buffer.length > CAPACITY) buffer.shift();
}

export function microTraceSnapshot(): MicroTraceEntry[] {
  return [...buffer];
}