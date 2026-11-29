"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function MobileIntroEyes({ className }: { className: string }) {
  const [eyesClosed, setEyesClosed] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let active = true;
    const timers = new Set<number>();

    const schedule = (callback: () => void, delay: number) => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        if (active) callback();
      }, delay);

      timers.add(timer);
    };

    const blinkTwice = () => {
      setEyesClosed(true);
      schedule(() => {
        setEyesClosed(false);
        schedule(() => {
          setEyesClosed(true);
          schedule(() => {
            setEyesClosed(false);
            schedule(blinkTwice, 3_200 + Math.random() * 1_800);
          }, 130);
        }, 110);
      }, 130);
    };

    schedule(blinkTwice, 2_000);

    return () => {
      active = false;
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  return (
    <div aria-hidden="true" data-intro-eyes-frame className={className}>
      <Image
        src="/intro-eyes.png?v=2"
        alt=""
        fill
        priority
        sizes="80vw"
        className="object-contain transition-opacity duration-75"
        style={{ opacity: eyesClosed ? 0 : 1 }}
      />
      <Image
        src="/intro-eyes_closed.png?v=2"
        alt=""
        fill
        priority
        sizes="80vw"
        className="object-contain transition-opacity duration-75"
        style={{ opacity: eyesClosed ? 1 : 0 }}
      />
    </div>
  );
}
