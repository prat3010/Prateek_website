'use client';

import React from 'react';

/**
 * Unified Skyline SVG Definitions.
 * Centralizes all atmospheric lighting gradients, searchlight cones, and architectural hatch patterns
 * into a single global <defs> block mounted in Layer0.
 */
const SkylineDefs = React.memo(function SkylineDefs() {
  return (
    <defs>
      {/* ── Searchlight Gradients (Noir / Default) ── */}
      <linearGradient id="leftLightGrad" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stopColor="rgba(250, 250, 250, 0.15)" />
        <stop offset="60%" stopColor="rgba(250, 250, 250, 0.04)" />
        <stop offset="100%" stopColor="rgba(250, 250, 250, 0)" />
      </linearGradient>

      <linearGradient id="rightLightGrad" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stopColor="rgba(250, 250, 250, 0.18)" />
        <stop offset="50%" stopColor="rgba(250, 250, 250, 0.05)" />
        <stop offset="100%" stopColor="rgba(250, 250, 250, 0)" />
      </linearGradient>

      <linearGradient id="blimpLightGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(255, 255, 255, 0.42)" />
        <stop offset="25%" stopColor="rgba(255, 255, 255, 0.22)" />
        <stop offset="65%" stopColor="rgba(255, 255, 255, 0.06)" />
        <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
      </linearGradient>

      {/* ── Radial Moon Glow ── */}
      <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="rgba(255, 255, 255, 0.45)" />
        <stop offset="70%" stopColor="rgba(255, 255, 255, 0.08)" />
        <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
      </radialGradient>

      {/* ── Searchlight Gradients (Azure / Popart) ── */}
      <linearGradient id="leftLightGradPopart" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stopColor="rgba(41, 121, 255, 0.25)" />
        <stop offset="60%" stopColor="rgba(41, 121, 255, 0.06)" />
        <stop offset="100%" stopColor="rgba(41, 121, 255, 0)" />
      </linearGradient>

      <linearGradient id="rightLightGradPopart" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stopColor="rgba(255, 23, 68, 0.25)" />
        <stop offset="50%" stopColor="rgba(255, 23, 68, 0.06)" />
        <stop offset="100%" stopColor="rgba(255, 23, 68, 0)" />
      </linearGradient>

      <linearGradient id="blimpLightGradPopart" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(0, 230, 118, 0.45)" />
        <stop offset="30%" stopColor="rgba(0, 230, 118, 0.22)" />
        <stop offset="70%" stopColor="rgba(0, 230, 118, 0.05)" />
        <stop offset="100%" stopColor="rgba(0, 230, 118, 0)" />
      </linearGradient>

      {/* ── Searchlight Gradients (Neon Accent) ── */}
      <linearGradient id="leftLightGradNeon" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stopColor="rgba(0, 240, 255, 0.25)" />
        <stop offset="60%" stopColor="rgba(0, 240, 255, 0.06)" />
        <stop offset="100%" stopColor="rgba(0, 240, 255, 0)" />
      </linearGradient>

      <linearGradient id="rightLightGradNeon" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stopColor="rgba(255, 42, 85, 0.25)" />
        <stop offset="50%" stopColor="rgba(255, 42, 85, 0.06)" />
        <stop offset="100%" stopColor="rgba(255, 42, 85, 0)" />
      </linearGradient>

      <linearGradient id="blimpLightGradNeon" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(0, 240, 255, 0.45)" />
        <stop offset="30%" stopColor="rgba(0, 240, 255, 0.20)" />
        <stop offset="70%" stopColor="rgba(0, 240, 255, 0.05)" />
        <stop offset="100%" stopColor="rgba(0, 240, 255, 0)" />
      </linearGradient>

      {/* ── Sky Gradient Popart ── */}
      <radialGradient id="skyGradPopart" cx="50%" cy="40%" r="70%">
        <stop offset="0%" stopColor="#FFFDF6" />
        <stop offset="40%" stopColor="#FFE082" />
        <stop offset="100%" stopColor="#90CAF9" />
      </radialGradient>

      {/* ── Downward Bulbs & Fixtures ── */}
      <linearGradient id="downwardLightGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(255, 255, 255, 0.55)" />
        <stop offset="50%" stopColor="rgba(255, 255, 255, 0.2)" />
        <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
      </linearGradient>

      <linearGradient id="downwardLightGradPopart" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(255, 234, 0, 0.5)" />
        <stop offset="50%" stopColor="rgba(255, 234, 0, 0.15)" />
        <stop offset="100%" stopColor="rgba(255, 234, 0, 0)" />
      </linearGradient>

      {/* ── River Water Gradients ── */}
      <linearGradient id="riverGradNoir" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#111116" />
        <stop offset="100%" stopColor="#070709" />
      </linearGradient>

      <linearGradient id="riverGradPopart" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#B8DBD8" />
        <stop offset="55%" stopColor="#9BC4C4" />
        <stop offset="100%" stopColor="#81AAB0" />
      </linearGradient>

      {/* ── Mineral Watercolor Washes (Azure / Ligne Claire Print) ── */}
      <linearGradient id="wcSlateBlue" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#D3DFE7" />
        <stop offset="60%" stopColor="#B3C7D5" />
        <stop offset="100%" stopColor="#96AEC0" />
      </linearGradient>
      <linearGradient id="wcTeal" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#D8E6E4" />
        <stop offset="60%" stopColor="#B7D0CD" />
        <stop offset="100%" stopColor="#9AB8B5" />
      </linearGradient>
      <linearGradient id="wcSage" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#DCE4D2" />
        <stop offset="60%" stopColor="#BECBAE" />
        <stop offset="100%" stopColor="#A2B38F" />
      </linearGradient>
      <linearGradient id="wcRose" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#EBD4CE" />
        <stop offset="60%" stopColor="#DAB3AB" />
        <stop offset="100%" stopColor="#C4938B" />
      </linearGradient>
      <linearGradient id="wcOchre" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#F4E7C7" />
        <stop offset="60%" stopColor="#E8D2A4" />
        <stop offset="100%" stopColor="#D6B882" />
      </linearGradient>
      <linearGradient id="wcPeach" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#F0D8C3" />
        <stop offset="60%" stopColor="#E1B999" />
        <stop offset="100%" stopColor="#CC9B78" />
      </linearGradient>
      <linearGradient id="wcCream" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor="#F7F1E2" />
        <stop offset="65%" stopColor="#ECE1CB" />
        <stop offset="100%" stopColor="#D9CAB0" />
      </linearGradient>
      <linearGradient id="wcBrick" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0%" stopColor="#DFAFA2" />
        <stop offset="50%" stopColor="#CE9182" />
        <stop offset="100%" stopColor="#B87466" />
      </linearGradient>
      <linearGradient id="wcBridgeRose" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#E2B2A5" />
        <stop offset="100%" stopColor="#BE7E71" />
      </linearGradient>
      <linearGradient id="wcPierSlate" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#C8D5DF" />
        <stop offset="100%" stopColor="#94AAB9" />
      </linearGradient>

      {/* ── Architectural Hatch Patterns ── */}
      {/* Layer 1 Background Hatch */}
      <pattern id="hatch-bg" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(250, 250, 250, 0.08)" strokeWidth="0.8" />
      </pattern>
      <pattern id="hatch-bg-black" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(43, 43, 54, 0.07)" strokeWidth="0.8" />
      </pattern>

      {/* Layer 2 Midground Hatch */}
      <pattern id="hatch-mid" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(250, 250, 250, 0.15)" strokeWidth="1.0" />
      </pattern>
      <pattern id="hatch-mid-black" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(43, 43, 54, 0.11)" strokeWidth="0.95" />
      </pattern>

      {/* Layer 3 Foreground Hatch */}
      <pattern id="hatch-fg" width="10" height="10" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(250, 250, 250, 0.22)" strokeWidth="1.2" />
      </pattern>
      <pattern id="hatch-fg-black" width="10" height="10" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(43, 43, 54, 0.16)" strokeWidth="1.1" />
      </pattern>

      {/* Layer 3 Brick Mortar Texture */}
      <pattern id="brick-fg" width="24" height="12" patternUnits="userSpaceOnUse">
        <line x1="0" y1="6" x2="24" y2="6" stroke="var(--skyline-mortar-stroke)" strokeWidth="0.8" />
        <line x1="0" y1="12" x2="24" y2="12" stroke="var(--skyline-mortar-stroke)" strokeWidth="0.8" />
        <line x1="12" y1="0" x2="12" y2="6" stroke="var(--skyline-mortar-stroke)" strokeWidth="0.8" />
        <line x1="0" y1="6" x2="0" y2="12" stroke="var(--skyline-mortar-stroke)" strokeWidth="0.8" />
        <line x1="24" y1="6" x2="24" y2="12" stroke="var(--skyline-mortar-stroke)" strokeWidth="0.8" />
      </pattern>
    </defs>
  );
});

export default SkylineDefs;
