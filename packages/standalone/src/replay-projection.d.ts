import type {GameStateLogEntry} from '@gi-tcg/core';
export function project32(frames:readonly GameStateLogEntry[],events:readonly unknown[][],snapshots:readonly unknown[][],final:readonly unknown[]|undefined,step:number,seat:0|1):unknown[];
