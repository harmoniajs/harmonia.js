import { DurableObject } from "cloudflare:workers";
import type { AtomicStateStore } from "harmonia.js/http";

export class State extends DurableObject {}

export declare const state: AtomicStateStore;
