'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Lightweight field-notes modal: a paper "index card" pinned over a dimmed
 * page. No external deps — framer-motion for the entrance/exit, Escape and
 * backdrop-click to close.
 */
const Modal: React.FC<ModalProps> = ({ open, onClose, title, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* backdrop */}
          <div
            className="absolute inset-0 bg-foreground/30 backdrop-blur-[2px]"
            onClick={onClose}
          />
          {/* the card */}
          <motion.div
            role="dialog"
            aria-modal="true"
            className="relative w-full max-w-sm bg-card text-card-foreground rounded-lg shadow-2xl border-2 border-foreground/15 p-6"
            initial={{ opacity: 0, y: 24, rotate: -1.5, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, rotate: -0.5, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
          >
            {/* bit of tape holding the card up */}
            <div className="tape absolute -top-3 left-1/2 -translate-x-1/2 w-20 h-6 rounded-[2px]" />
            {title && (
              <h2 className="font-hand text-3xl font-bold text-foreground mb-4 text-center">
                {title}
              </h2>
            )}
            <button
              onClick={onClose}
              className="absolute top-3 right-3 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default Modal;
