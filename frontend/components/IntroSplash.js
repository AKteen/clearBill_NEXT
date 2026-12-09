"use client";
import { useEffect, useRef } from "react";
import Icon from "./Icon";

const SCALE = 2500 / 3900;
const ms = (value) => Math.round(value * SCALE);
const SPRING = "cubic-bezier(.34,1.56,.64,1)";

function ease(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function bez(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

function flight(dx, goingRight, factor, alpha, spin, dur) {
  const spawn = 140 / dur;
  const end = (140 + 500) / dur;
  const steps = 22;
  const startX = goingRight ? 0 : dx;
  const endX = goingRight ? dx : 0;
  const height = Math.max(40, Math.min(120, Math.abs(dx) * 0.22));
  const arc = (goingRight ? -1 : 1) * height * 1.35;
  const c1 = startX + (endX - startX) * 0.15;
  const c2 = startX + (endX - startX) * 0.85;
  const frame = (x, y, scale, progress) => {
    const rotate = spin === "tilt"
      ? `rotate(${-10 + 20 * progress}deg)`
      : `perspective(500px) rotateY(${progress * 720}deg)`;
    return `translate(${x}px,${y}px) scale(${scale}) ${rotate}`;
  };
  const keys = [
    { offset: 0, opacity: 0, transform: frame(startX, 0, 0.2 * factor, 0) },
    { offset: spawn, opacity: alpha, transform: frame(startX, 0, factor, 0) },
  ];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const curved = ease(t);
    keys.push({
      offset: spawn + (end - spawn) * t,
      opacity: alpha,
      transform: frame(
        bez(startX, c1, c2, endX, curved),
        bez(0, arc, arc, 0, curved),
        factor * (1 + 0.12 * Math.sin(Math.PI * t)),
        curved,
      ),
    });
  }
  keys.push({ offset: 1, opacity: 0, transform: frame(endX, 0, 0.2 * factor, 1) });
  return keys;
}

export default function IntroSplash({ onDone }) {
  const sceneRef = useRef(null);
  const empRef = useRef(null);
  const coRef = useRef(null);
  const invoiceRef = useRef(null);
  const moneyRef = useRef(null);
  const tickRef = useRef(null);
  const wordRef = useRef(null);
  const tagRef = useRef(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const animations = [];
    const ghosts = [];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const run = (el, frames, delay, duration, easing) => {
      if (!el) return;
      animations.push(el.animate(frames, {
        delay, duration, easing: easing || "linear", fill: "forwards",
      }));
    };
    const pop = (el, delay, duration) => {
      run(el, [
        { opacity: 0, transform: "scale(0)" },
        { opacity: 1, transform: "scale(1)" },
      ], delay, duration, SPRING);
    };
    const hide = (el, delay, duration) => {
      run(el, [
        { opacity: 1, transform: "scale(1)" },
        { opacity: 0, transform: "scale(0)" },
      ], delay, duration, "ease-in");
    };
    const fly = (main, dx, goingRight, delay, spin) => {
      const duration = ms(750);
      run(main, flight(dx, goingRight, 1, 1, spin, 750), delay, duration);
      for (let i = 0; i < 6; i += 1) {
        const ghost = document.createElement("div");
        ghost.className = "cb-ghost";
        sceneRef.current.appendChild(ghost);
        ghosts.push(ghost);
        const factor = 0.92 - i * 0.09;
        const alpha = 0.4 * (1 - i / 6);
        run(ghost, flight(dx, goingRight, factor, alpha, spin, 750), delay + ms((i + 1) * 28), duration);
      }
    };

    let timer;
    if (reduced) {
      if (tickRef.current) tickRef.current.style.opacity = "1";
      if (wordRef.current) wordRef.current.style.opacity = "1";
      if (tagRef.current) tagRef.current.style.opacity = "1";
      timer = setTimeout(() => onDoneRef.current(), 400);
    } else {
      const employee = empRef.current.getBoundingClientRect();
      const company = coRef.current.getBoundingClientRect();
      const dx = (company.left + company.width / 2) - (employee.left + employee.width / 2);
      pop(empRef.current, ms(0), ms(260));
      hide(empRef.current, ms(300), ms(160));
      fly(invoiceRef.current, dx, true, ms(300), "tilt");
      pop(coRef.current, ms(880), ms(280));
      hide(coRef.current, ms(1300), ms(160));
      fly(moneyRef.current, dx, false, ms(1300), "coin");
      pop(empRef.current, ms(1890), ms(280));
      hide(empRef.current, ms(2300), ms(200));
      pop(tickRef.current, ms(2550), ms(480));
      run(wordRef.current, [
        { opacity: 0, transform: "scale(.55)", filter: "blur(8px)" },
        { opacity: 1, transform: "scale(1)", filter: "blur(0px)" },
      ], ms(2800), ms(560), SPRING);
      run(tagRef.current, [{ opacity: 0 }, { opacity: 1 }], ms(3250), ms(500), "ease-out");
      timer = setTimeout(() => onDoneRef.current(), 2500);
    }

    return () => {
      clearTimeout(timer);
      animations.forEach((item) => item.cancel());
      ghosts.forEach((item) => item.remove());
    };
  }, []);

  return (
    <div className="cb-intro" role="presentation">
      <style>{`
        .cb-intro {
          position: fixed; inset: 0; z-index: 50;
          background: #fff; display: grid; place-items: center;
          font-family: "Google Sans Flex", "Google Sans", sans-serif;
          --c: clamp(64px, 13vw, 96px);
          --m: calc(var(--c) * .72);
        }
        .cb-stage { position: relative; width: min(94vw, 760px); min-height: 340px; display: grid; place-items: center; }
        .cb-final { display: grid; justify-items: center; gap: 14px; text-align: center; }
        .cb-tick, .cb-word, .cb-tag, .cb-chip, .cb-mover { opacity: 0; }
        .cb-tick {
          width: calc(var(--c) * .62); height: calc(var(--c) * .62);
          border-radius: 50%; background: #0ea5e9; color: #fff;
          display: grid; place-items: center; transform: scale(0);
        }
        .cb-word { margin: 0; font-weight: 600; font-size: clamp(46px, 12.5vw, 118px); letter-spacing: -0.035em; line-height: 1.05; color: #000; transform: scale(.55); }
        .cb-tag { margin: -4px 0 0; font-weight: 500; font-size: clamp(14px, 2.4vw, 19px); color: #6b7280; }
        .cb-scene {
          position: absolute; left: 50%; top: 50%; width: min(100%, 560px); height: var(--c);
          transform: translate(-50%, -50%); display: flex; justify-content: space-between; align-items: center;
          pointer-events: none;
        }
        .cb-chip {
          width: var(--c); height: var(--c); border-radius: 50%;
          background: #e0f2fe; color: #0ea5e9; display: grid; place-items: center; transform: scale(0);
        }
        .cb-mover, .cb-ghost {
          position: absolute; top: 50%; left: calc((var(--c) - var(--m)) / 2);
          width: var(--m); height: var(--m); margin-top: calc(var(--m) / -2); border-radius: 50%;
        }
        .cb-mover {
          z-index: 2; background: #0ea5e9; color: #fff; display: grid; place-items: center;
          box-shadow: 0 6px 16px rgba(14, 165, 233, .35);
        }
        .cb-ghost { z-index: 1; background: #0ea5e9; filter: blur(1.5px); }
      `}</style>
      <div className="cb-stage">
        <div className="cb-scene" ref={sceneRef} aria-hidden="true">
          <div className="cb-chip" ref={empRef}><Icon name="person" size={54} color="#0ea5e9" /></div>
          <div className="cb-chip" ref={coRef}><Icon name="apartment" size={54} color="#0ea5e9" /></div>
          <div className="cb-mover" ref={invoiceRef}><Icon name="receipt_long" size={34} color="#fff" /></div>
          <div className="cb-mover" ref={moneyRef}><Icon name="payments" size={34} color="#fff" /></div>
        </div>
        <div className="cb-final">
          <div className="cb-tick" ref={tickRef}><Icon name="check" size={32} color="#fff" /></div>
          <h1 className="cb-word" ref={wordRef}>ClearBill</h1>
          <p className="cb-tag" ref={tagRef}>Agentic AI invoice auditor</p>
        </div>
      </div>
    </div>
  );
}
