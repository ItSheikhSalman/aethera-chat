'use client';

import React from 'react';
import { motion } from 'framer-motion';
import styles from './GlowingCard.module.css';

export default function GlowingCard({ children, className = '', style = {}, delay = 0 }) {
  return (
    <motion.div 
      className={`${styles.glowingWrapper} ${className}`} 
      style={style}
      initial={{ opacity: 0, x: 100, y: 100 }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: false, margin: "-50px" }}
      transition={{ type: "spring", stiffness: 50, damping: 20, delay, ease: "easeOut" }}
      whileHover={{ y: -5, x: -5, transition: { duration: 0.2 } }}
    >
      <div className={styles.glowEffect} />
      <div className={styles.innerContent}>
        {children}
      </div>
    </motion.div>
  );
}
