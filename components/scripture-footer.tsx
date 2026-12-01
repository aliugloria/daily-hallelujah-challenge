"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

const scriptures = [
  {
    reference: "Revelation 19:1",
    text: "Hallelujah! Salvation, and glory, and power belong to our God.",
  },
  {
    reference: "Revelation 19:3-4",
    text: "Amen! Hallelujah!",
  },
  {
    reference: "Revelation 19:6",
    text: "Hallelujah! For the Lord our God, the Almighty, reigns!",
  },
  {
    reference: "Psalm 135:1-3",
    text: "Praise the LORD, for the LORD is good. Sing praises to his name, for that is pleasant.",
  },
  {
    reference: "Psalm 149:1-6",
    text: "Sing to the LORD a new song, his praise in the assembly of the saints.",
  },
  {
    reference: "Psalm 22:23-31",
    text: "Shout Hallelujah, you God-worshipers",
  },
  {
    reference: "Joshua 6:20",
    text: "So the people shouted … and the wall fell down flat",
  },
  {
    reference: "1 Chronicles 16:36",
    text: "All the people said, 'Amen,' and praised the LORD.",
  },
];

export function ScriptureFooter() {
  const [index, setIndex] = useState(0);
  const reducedMotion = useReducedMotion();
  const scripture = scriptures[index];

  useEffect(() => {
    const interval = window.setInterval(() => {
      setIndex((current) => (current + 1) % scriptures.length);
    }, 60_000);

    return () => window.clearInterval(interval);
  }, []);

  return (
    <footer className="today-footer">
      <AnimatePresence initial={false} mode="wait">
        <motion.figure
          key={scripture.reference}
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? undefined : { opacity: 0, transition: { duration: 0.3, ease: "easeIn" } }}
          transition={{ duration: 0.85, ease: "easeOut" }}
        >
          <blockquote>
            <p className="text-white/35">“{scripture.text}”</p>
          </blockquote>
          <figcaption>
            <cite>{scripture.reference}</cite>
          </figcaption>
        </motion.figure>
      </AnimatePresence>
    </footer>
  );
}
