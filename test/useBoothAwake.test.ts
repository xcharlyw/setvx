import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBoothAwake } from "../src/lib/useBoothAwake";

// useFocusEffect(cb): capture cb so the test can play focus / blur by hand.
// useCallback: identity (no React renderer in this node test environment).
const focusCallbacks: (() => void | (() => void))[] = [];
vi.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void | (() => void)) => void focusCallbacks.push(cb),
}));
vi.mock("react", () => ({ useCallback: <T,>(fn: T) => fn }));
vi.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: vi.fn(() => Promise.resolve()),
  deactivateKeepAwake: vi.fn(),
}));

beforeEach(() => {
  focusCallbacks.length = 0;
  vi.clearAllMocks();
});

describe("useBoothAwake", () => {
  it("does nothing until the screen is focused", () => {
    useBoothAwake("setvx-prep");
    expect(focusCallbacks).toHaveLength(1);
    expect(activateKeepAwakeAsync).not.toHaveBeenCalled();
  });

  it.each(["setvx-prep", "setvx-playlist", "setvx-mixer"])("activates %s on focus", (tag) => {
    useBoothAwake(tag);
    focusCallbacks[0]();
    expect(activateKeepAwakeAsync).toHaveBeenCalledExactlyOnceWith(tag);
    expect(deactivateKeepAwake).not.toHaveBeenCalled();
  });

  it.each(["setvx-prep", "setvx-playlist", "setvx-mixer"])("releases %s on blur/unmount", (tag) => {
    useBoothAwake(tag);
    const cleanup = focusCallbacks[0]();
    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(deactivateKeepAwake).toHaveBeenCalledExactlyOnceWith(tag);
  });

  it("releases only its own tag", () => {
    useBoothAwake("setvx-mixer");
    (focusCallbacks[0]() as () => void)();
    expect(deactivateKeepAwake).not.toHaveBeenCalledWith("setvx-prep");
    expect(deactivateKeepAwake).not.toHaveBeenCalledWith("setvx-playlist");
  });

  it("re-activates when focus returns", () => {
    useBoothAwake("setvx-prep");
    (focusCallbacks[0]() as () => void)();
    focusCallbacks[0]();
    expect(activateKeepAwakeAsync).toHaveBeenCalledTimes(2);
  });
});

// Static guard: which screens keep the phone awake. Not a device test.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("keep-awake coverage by screen", () => {
  const root = join(__dirname, "..", "app");
  const usage = (re: RegExp) =>
    walk(root)
      .filter((f) => re.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f).split("\\").join("/"))
      .sort();

  it("useBoothAwake is used on prep, playlist and mixer only", () => {
    expect(usage(/useBoothAwake\(/)).toEqual(["mixer.tsx", "playlist/[id].tsx", "prep/[id].tsx"]);
  });

  it("each screen uses its own tag", () => {
    const tags = walk(root).flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/useBoothAwake\("([^"]+)"\)/g)].map((m) => m[1]),
    );
    expect(tags.sort()).toEqual(["setvx-mixer", "setvx-playlist", "setvx-prep"]);
  });

  it("no other screen touches expo-keep-awake except the timer", () => {
    expect(usage(/expo-keep-awake/)).toEqual(["timer.tsx"]);
  });
});
