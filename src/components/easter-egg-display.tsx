'use client';

import React, { useEffect, useState } from 'react';
import { EasterEggTrigger, WUG_BONUS } from '@/lib/engine';
import { motion, AnimatePresence } from 'framer-motion';
import Wug from '@/components/wug';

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
      const timer = setTimeout(onComplete, 3000);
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
        className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 pointer-events-none"
        onClick={onComplete}
      >
        <motion.div
          initial={{ scale: 0, rotate: -180 }}
          animate={{ scale: 1, rotate: 0 }}
          className="bg-card text-foreground px-8 py-6 rounded-lg shadow-2xl max-w-md border-2 border-foreground/15"
        >
          <div className="text-6xl mb-4">🧠</div>
          <h2 className="font-hand text-3xl font-bold mb-3">CHOMSKY APPROVES!</h2>
          <blockquote className="italic text-lg border-l-4 border-foreground/20 pl-4 mb-3">
            "Colorless green ideas sleep furiously."
          </blockquote>
          <p className="text-sm text-muted-foreground">
            Your words demonstrate linguistic creativity that would make Noam proud!
          </p>
        </motion.div>
      </motion.div>
    );
  }

  if (easterEgg.type === 'cognitive-fireworks') {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none"
      >
        {Array.from({ length: 10 }).map((_, i) => (
          <motion.div
            key={i}
            initial={{ scale: 0, opacity: 1 }}
            animate={{
              scale: [0, 2, 3],
              opacity: [1, 0.5, 0]
            }}
            transition={{
              duration: 2,
              delay: i * 0.1,
              ease: 'easeOut'
            }}
            style={{
              position: 'absolute',
              left: `${30 + Math.random() * 40}%`,
              top: `${30 + Math.random() * 40}%`,
              background: `hsl(${i * 36}, 70%, 60%)`
            }}
            className="w-32 h-32 rounded-full"
          />
        ))}

        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card text-foreground px-8 py-4 rounded-lg shadow-2xl z-10 border-2 border-foreground/15"
        >
          <h2 className="font-hand text-3xl font-bold mb-2">🎭 Cognitive Development!</h2>
          <p className="text-muted-foreground">
            Jean Piaget would celebrate this milestone in linguistic understanding!
          </p>
        </motion.div>
      </motion.div>
    );
  }

  return null;
};

export default EasterEggDisplay;
