import { hear, type Heard, type Options } from './trace';
import type { Room } from './room';

export interface Ask { id: number; room: Room; options: Options }
export interface Answer { id: number; heard: Heard }
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  const heard = hear(data.room, data.options);
  (self as unknown as Worker).postMessage({ id: data.id, heard } satisfies Answer, [heard.left.buffer, heard.right.buffer]);
};
