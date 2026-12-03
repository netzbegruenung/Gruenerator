import { motion, AnimatePresence } from 'motion/react';
import type React from 'react';

interface LightboxProps {
  isOpen: boolean;
  onClose: () => void;
  imageSrc: string;
  altText?: string;
  actions?: React.ReactNode;
}

export const Lightbox: React.FC<LightboxProps> = ({
  isOpen,
  onClose,
  imageSrc,
  altText,
  actions,
}) => {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 bg-black/90 flex items-center justify-center z-40 cursor-zoom-out"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- only shields backdrop clicks from closing the lightbox, not an operable control itself */}
        <div
          className="relative max-w-[95vw] max-h-[95vh] flex flex-col items-center gap-md cursor-default"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="absolute -top-10 right-0 bg-transparent border-none text-white text-[32px] cursor-pointer p-sm leading-none"
            onClick={onClose}
            aria-label="Lightbox schließen"
          >
            ×
          </button>
          <img
            src={imageSrc}
            alt={altText || 'Vergrößertes Bild'}
            className="max-w-[95vw] max-h-[85vh] object-contain rounded-md"
          />
          {actions && (
            <div className="flex items-center gap-sm bg-grey-900/80 backdrop-blur-sm rounded-full px-md py-xs">
              {actions}
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

export default Lightbox;
