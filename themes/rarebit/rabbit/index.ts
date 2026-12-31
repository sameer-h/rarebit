import type { Actor } from '../../../src/scene/actor.ts';
import { hop, idle, settle } from './motion.ts';
import { draw, type RabbitPose, seatedPose } from './shape.ts';

export const rabbit: Actor<RabbitPose> = {
	seated: seatedPose,
	idle,
	hop,
	settle,
	draw,
};
