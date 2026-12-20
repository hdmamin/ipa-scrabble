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
      const timer = setTimeout(onComplete, 2600);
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
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 pointer-events-none overflow-hidden"
      >
        {/* Green-idea burst: starts tiny + grayscale, rapidly expands to huge
            + green with a flash of light, then contracts ~12% and fades. The
            grayscale->green is a crossfade (grayscale base + a color layer
            fading in) — more reliable than animating filter strings. */}
        <motion.div
          className="relative"
          style={{ height: '30vh', aspectRatio: '445 / 417' }}
          initial={{ scale: 0.04, opacity: 1 }}
          animate={{ scale: [0.04, 1, 1, 0.88], opacity: [1, 1, 1, 0] }}
          transition={{
            duration: 2.2,
            times: [0, 0.28, 0.5, 1],
            ease: ['easeOut', 'linear', 'easeInOut'],
          }}
        >
          {/* flash of light radiating from behind the idea */}
          <motion.div
            className="absolute pointer-events-none"
            style={{
              inset: '-35%',
              background:
                'radial-gradient(circle, rgba(255,255,255,0.7) 0%, rgba(255,255,255,0) 60%)',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.85, 0.2, 0] }}
            transition={{ duration: 2.2, times: [0, 0.28, 0.5, 1], ease: 'easeOut' }}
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
            animate={{ opacity: [0, 1, 1, 1] }}
            transition={{ duration: 2.2, times: [0, 0.28, 0.5, 1] }}
          />
        </motion.div>
      </motion.div>
    );
  }

  return null;
};

export default EasterEggDisplay;
