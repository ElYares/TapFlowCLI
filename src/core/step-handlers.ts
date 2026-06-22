import type { Browser } from "webdriverio";

import type { Framework } from "./scaffold.js";
import {
  resolveSelector,
  toWdioSelector,
  type Platform,
  type ResolvedSelector,
} from "../selectors/selector-resolver.js";
import type { SelectorMap } from "../selectors/selector-map.js";
import type { ActionName, NormalizedStep } from "./spec/schema.js";

export interface StepContext {
  browser: Browser;
  platform: Platform;
  framework: Framework;
  selectorMap: SelectorMap;
  defaultTimeout: number;
}

/** Resuelve el `target` de un paso a un selector WDIO + su selector resuelto (para run.json). */
export function resolveTarget(
  ctx: StepContext,
  target: string,
): { wdio: string; selector: ResolvedSelector } {
  const selector = resolveSelector(target, ctx.platform, ctx.framework, ctx.selectorMap);
  return { wdio: toWdioSelector(selector), selector };
}

/** Error de asercion del motor (se distingue de fallos de infraestructura). */
export class AssertionError extends Error {
  override name = "AssertionError";
}

type Handler = (ctx: StepContext, step: NormalizedStep) => Promise<void>;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function timeoutOf(ctx: StepContext, step: NormalizedStep): number {
  const t = step.params["timeout"];
  return typeof t === "number" ? t : ctx.defaultTimeout;
}

/**
 * Registro de handlers: cada accion del spec se compila a una o varias llamadas
 * WebdriverIO (ver docs/05 seccion 3). Un handler que lanza marca step.fail.
 */
export const HANDLERS: Record<ActionName, Handler> = {
  // La app se lanza al crear la sesion (capability `app`); este paso confirma.
  launchApp: async () => {},

  terminateApp: async (ctx, step) => {
    const appId = step.params["appId"] as string | undefined;
    if (appId) await ctx.browser.terminateApp(appId);
  },

  waitForVisible: async (ctx, step) => {
    await ctx.browser.$(resolveTarget(ctx, step.target!).wdio).waitForDisplayed({
      timeout: timeoutOf(ctx, step),
    });
  },

  waitForGone: async (ctx, step) => {
    await ctx.browser.$(resolveTarget(ctx, step.target!).wdio).waitForDisplayed({
      timeout: timeoutOf(ctx, step),
      reverse: true,
    });
  },

  wait: async (_ctx, step) => {
    await sleep(step.params["ms"] as number);
  },

  tap: async (ctx, step) => {
    const el = ctx.browser.$(resolveTarget(ctx, step.target!).wdio);
    await el.waitForDisplayed({ timeout: ctx.defaultTimeout });
    await el.click();
  },

  type: async (ctx, step) => {
    const el = ctx.browser.$(resolveTarget(ctx, step.target!).wdio);
    await el.waitForDisplayed({ timeout: ctx.defaultTimeout });
    await el.setValue(step.params["text"] as string);
    if (step.params["hideKeyboardAfter"] === true) {
      await ctx.browser.hideKeyboard().catch(() => {});
    }
  },

  clearText: async (ctx, step) => {
    await ctx.browser.$(resolveTarget(ctx, step.target!).wdio).clearValue();
  },

  back: async (ctx) => {
    await ctx.browser.back();
  },

  hideKeyboard: async (ctx) => {
    await ctx.browser.hideKeyboard().catch(() => {});
  },

  assertVisible: async (ctx, step) => {
    const el = ctx.browser.$(resolveTarget(ctx, step.target!).wdio);
    const visible = await el.isDisplayed().catch(() => false);
    if (!visible) throw new AssertionError(`"${step.target}" no esta visible`);
  },

  assertNotVisible: async (ctx, step) => {
    const el = ctx.browser.$(resolveTarget(ctx, step.target!).wdio);
    const visible = await el.isDisplayed().catch(() => false);
    if (visible) throw new AssertionError(`"${step.target}" SI esta visible (se esperaba oculto)`);
  },

  assertText: async (ctx, step) => {
    const actual = (await ctx.browser.$(resolveTarget(ctx, step.target!).wdio).getText()) ?? "";
    const equals = step.params["equals"] as string | undefined;
    const contains = step.params["contains"] as string | undefined;
    if (equals !== undefined && actual !== equals) {
      throw new AssertionError(`texto esperado "${equals}" pero se obtuvo "${actual}"`);
    }
    if (contains !== undefined && !actual.includes(contains)) {
      throw new AssertionError(`se esperaba que el texto contuviera "${contains}" pero fue "${actual}"`);
    }
  },

  // El screenshot explicito lo gestiona el runner (politica + captura); aqui no-op.
  screenshot: async () => {},
};
