import { startEngine as start, type BackgroundEngine } from "@logic-grids/engine";

/** Starts the engine, which knows what rules mean. A website that is built without it has null here, from `off.ts`. */
export const startEngine: (() => BackgroundEngine) | null = start;
