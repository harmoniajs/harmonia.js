"use client";

import Image from "next/image";
import { useState } from "react";
import icon from "../app/icon.svg";

/** The message from the homepage's JSX example, as Discord shows it. */
export function BrokenBuild() {
  const [isFixing, setIsFixing] = useState(false);
  return (
    <div className="flex gap-4 rounded-xl border bg-white p-5 pb-2 text-[#313338] dark:bg-[#1a1a1e] dark:text-[#dbdee1]">
      <Image src={icon} alt="" className="size-10 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm">
          <span className="font-medium text-[#060607] dark:text-white">Your bot</span>
          <span className="rounded bg-[#5865f2] px-1 text-[10px] leading-4 font-semibold text-white">
            APP
          </span>
        </p>
        <div
          className={`mt-1.5 max-w-sm rounded-lg border border-l-4 bg-[#f2f3f5] p-4 transition-colors dark:bg-[#242429] ${isFixing ? "border-l-[#57f287]" : "border-l-[#ed4245]"}`}
        >
          <p className="text-lg font-semibold text-[#060607] dark:text-white">
            The build is broken
          </p>
          <p aria-live="polite" className="mt-1.5 text-[15px]">
            {isFixing ? (
              <>
                <span className="rounded bg-[#5865f2]/15 px-0.5 font-medium text-[#505cdc] dark:bg-[#5865f2]/30 dark:text-[#c9cdfb]">
                  @you
                </span>{" "}
                is on it.
              </>
            ) : (
              "Nobody is on it."
            )}
          </p>
          <button
            type="button"
            onClick={() => setIsFixing(true)}
            className="mt-3 h-8 cursor-pointer rounded-lg bg-[#5865f2] px-4 text-sm font-medium text-white transition-colors hover:bg-[#4752c4]"
          >
            I've got it
          </button>
        </div>
        <p className={`mt-1 text-[10px] text-[#80848e] ${isFixing ? "" : "invisible"}`}>(edited)</p>
      </div>
    </div>
  );
}
