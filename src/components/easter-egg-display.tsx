'use client';

import React, { useEffect, useState } from 'react';
import { EasterEggTrigger, WUG_BONUS } from '@/lib/engine';
import { motion, AnimatePresence } from 'framer-motion';
import Wug from '@/components/wug';

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

interface EasterEggDisplayProps {
  easterEgg: EasterEggTrigger;
  onComplete: () => void;
}

const EasterEggDisplay: React.FC<EasterEggDisplayProps> = ({ easterEgg, onComplete }) => {
  const [wugs, setWugs] = useState<Array<{ id: number; x: number; y: number; delay: number }>>([]);

  useEffect(() => {
    if (easterEgg.type === 'wug-rain') {
      // Generate wugs falling from the sky
      const newWugs = Array.from({ length: 60 }, (_, i) => ({
        id: i,
        x: Math.random() * 100,
        y: Math.random() * -50,
        delay: i * 0.05
      }));
      setWugs(newWugs);

      // Clear after the (denser) rainfall completes
      const timer = setTimeout(onComplete, 7000);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(onComplete, 4700);
      return () => clearTimeout(timer);
    }
  }, [easterEgg, onComplete]);

  if (easterEgg.type === 'wug-rain') {
    return (
      <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
        <AnimatePresence>
          {wugs.map((wug) => (
            <motion.div
              key={wug.id}
              initial={{ y: wug.y, x: wug.x, opacity: 0 }}
              animate={{
                y: '110vh',
                opacity: [0, 1, 1, 0],
                rotate: [0, 360]
              }}
              transition={{
                duration: 4,
                delay: wug.delay,
                ease: 'linear'
              }}
              style={{
                position: 'absolute',
                left: `${wug.x}%`
              }}
            >
              <Wug className="w-10 h-10" />
            </motion.div>
          ))}
        </AnimatePresence>

        {/* Bonus flash — a prominent centered "stamp" card that pops in as the
            rain begins (so the +bonus is never missed), holds, then fades */}
        <motion.div
          initial={{ opacity: 0, scale: 0.2 }}
          animate={{ opacity: [0, 1, 1, 0], scale: [0.2, 1.15, 1, 1] }}
          transition={{ duration: 3.4, times: [0, 0.1, 0.8, 1], ease: 'easeOut' }}
          className="absolute inset-0 flex items-center justify-center"
        >
          <div className="bg-card/95 border-4 border-red-600 rounded-2xl px-10 sm:px-14 py-5 sm:py-7 shadow-2xl text-center -rotate-2">
            <div className="font-note text-lg sm:text-xl text-muted-foreground">wug bonus!</div>
            <div className="font-hand text-7xl sm:text-8xl font-bold text-red-600 leading-none">
              +{WUG_BONUS}
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  if (easterEgg.type === 'chomsky-reaction') {
    // Timeline (fractions of the ~4.4s burst):
    //   color flickers gray->green->gray->green from t=0 (same pace as before,
    //   done by ~0.42) — the expansion + recoil run underneath it
    //   0.086-0.814  pause (~3.2s) — image pulses in size (2 slow swells);
    //                "colorless green idea" caption shows here (~3s)
    //   0.814-1.000  slow fade-out — caption and idea fade together
    const T = 4.4;
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none overflow-hidden"
      >
        {/* The green idea: tiny+grayscale -> rapidly huge+green -> sharp
            jittery recoil -> pause -> slow fade. Grayscale->green is a
            crossfade (grayscale base + color layer fading in). */}
        <motion.div
          className="relative"
          style={{ height: '54vh', aspectRatio: '445 / 417' }}
          initial={{ scale: 0.04, opacity: 1 }}
          animate={{
            scale: [0.04, 1, 0.8, 0.87, 0.82, 0.86, 0.82, 0.86, 0.82, 0.82],
            opacity: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
          }}
          transition={{
            duration: T,
            times: [0, 0.043, 0.055, 0.066, 0.086, 0.268, 0.45, 0.632, 0.814, 1],
            ease: [
              'easeOut',
              'easeOut',
              'easeInOut',
              'easeInOut',
              'easeInOut',
              'easeInOut',
              'easeInOut',
              'easeInOut',
              'easeInOut',
            ],
          }}
        >
          {/* flash of light radiating from behind the idea */}
          <motion.div
            className="absolute pointer-events-none"
            style={{
              inset: '-35%',
              background:
                'radial-gradient(circle, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 60%)',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.9, 0.2, 0, 0] }}
            transition={{ duration: T, times: [0, 0.043, 0.095, 0.19, 1], ease: 'easeOut' }}
          />
          {/* grayscale base */}
          <img
            src={`${BASE_PATH}/green-idea.png`}
            alt=""
            aria-hidden
            draggable={false}
            className="absolute inset-0 w-full h-full"
            style={{ filter: 'grayscale(1)' }}
          />
          {/* color layer fading in over it */}
          <motion.img
            src={`${BASE_PATH}/green-idea.png`}
            alt="A green idea"
            draggable={false}
            className="absolute inset-0 w-full h-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0, 1, 1] }}
            transition={{
              duration: T,
              times: [0, 0.14, 0.28, 0.42, 1],
              ease: 'easeInOut',
            }}
          />
        </motion.div>

        {/* Annotation during the pause: a handwritten curved arrow pointing at
            the idea + "colorless green idea", held ~3s, fades with the idea. */}
        <motion.div
          className="absolute pointer-events-none"
          style={{ top: '15%', left: '56%' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0, 1, 1, 0] }}
          transition={{ duration: T, times: [0, 0.086, 0.12, 0.814, 1] }}
        >
          <div className="relative">
            {/* paper scrap with the handwritten caption */}
            <div className="bg-[#fffdf6] px-3 py-1.5 rounded-md shadow-lg rotate-2 border border-black/10">
              <span className="font-hand text-2xl font-bold text-[#141414] whitespace-nowrap">
                colorless green idea
              </span>
            </div>
            {/* handwritten curved arrow from the note toward the idea */}
            <svg
              width="130"
              height="120"
              viewBox="0 0 130 120"
              fill="none"
              className="absolute pointer-events-none"
              style={{ top: '55%', left: '-95px' }}
            >
              {/* light halo so the arrow reads over any background */}
              <path d="M120 6 C 104 60, 66 96, 18 108" stroke="#fffdf6" strokeWidth="8" strokeLinecap="round" />
              <path d="M18 108 L 38 104 M18 108 L 28 90" stroke="#fffdf6" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
              {/* ink arrow */}
              <path d="M120 6 C 104 60, 66 96, 18 108" stroke="#141414" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M18 108 L 38 104 M18 108 L 28 90" stroke="#141414" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </motion.div>
      </motion.div>
    );
  }

  return null;
};

export default EasterEggDisplay;
