'use client';

import React from 'react';
import { motion } from 'framer-motion';
import styles from './GlowingCard.module.css';

export default function GlowingCard({ children, className = '', style = {}, delay = 0 }) {
  return (
    <motion.div 
      className={`${styles.glowingWrapper} ${className}`} 
      style={style}
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.6, delay, ease: "easeOut" }}
      whileHover={{ y: -5, transition: { duration: 0.2 } }}
    >
      <div className={styles.glowEffect} />
      <div className={styles.innerContent}>
        {children}
      </div>
    </motion.div>
  );
}
