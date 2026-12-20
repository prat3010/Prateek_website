import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const runtime = 'nodejs';
export const alt = 'PRATEEQ — AI Engineering Ecosystem & Solutions Architecture';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

const PILLARS = [
  { label: 'Retriever', dot: '#5A8EB6' },
  { label: 'Scoping', dot: '#D95D67' },
  { label: 'Portal', dot: '#79B48B' },
  { label: 'SSH', dot: '#E28E66' },
] as const;

export default async function OpenGraphImage() {
  const [playfairBold, loraRegular, jetbrainsBold, jetbrainsRegular, islandBuf] =
    await Promise.all([
      readFile(join(process.cwd(), 'public/fonts/PlayfairDisplay-Bold.ttf')),
      readFile(join(process.cwd(), 'public/fonts/Lora-Regular.ttf')),
      readFile(join(process.cwd(), 'public/fonts/JetBrainsMono-Bold.ttf')),
      readFile(join(process.cwd(), 'public/fonts/JetBrainsMono-Regular.ttf')),
      readFile(join(process.cwd(), 'public/images/og-ecosystem-island.jpg')),
    ]);

  const islandDataUri = `data:image/jpeg;base64,${islandBuf.toString('base64')}`;

  const cream = '#F6F2E7';
  const ink = '#2B2B36';
  const mutedInk = '#4A4858';
  const rose = '#D95D67';

  return new ImageResponse(
    (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          backgroundColor: cream,
          overflow: 'hidden',
        }}
      >
        {/* Bespoke isometric ecosystem illustration framed cleanly inside the card */}
        <img
          src={islandDataUri}
          alt=""
          width={1060}
          height={556}
          style={{
            position: 'absolute',
            top: '37px',
            right: '36px',
            width: '1060px',
            height: '556px',
            objectFit: 'contain',
          }}
        />

        {/* Subtle editorial inner frame */}
        <div
          style={{
            position: 'absolute',
            top: '20px',
            left: '20px',
            right: '20px',
            bottom: '20px',
            display: 'flex',
            border: '2px solid rgba(43,43,54,0.82)',
            borderRadius: '10px',
            pointerEvents: 'none',
          }}
        />

        {/* Left Editorial Typography Column */}
        <div
          style={{
            position: 'relative',
            width: '54%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '64px 0 60px 68px',
            boxSizing: 'border-box',
          }}
        >
          {/* Top Eyebrow */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <div
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '9999px',
                backgroundColor: rose,
                display: 'flex',
              }}
            />
            <span
              style={{
                fontFamily: 'JetBrainsMono',
                fontWeight: 700,
                fontSize: '12.5px',
                letterSpacing: '0.18em',
                color: rose,
              }}
            >
              THE ECOSYSTEM
            </span>
          </div>

          {/* Center Brand Lockup */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: '-12px',
            }}
          >
            <span
              style={{
                fontFamily: 'PlayfairDisplay',
                fontWeight: 700,
                fontSize: '96px',
                lineHeight: 0.94,
                letterSpacing: '0.025em',
                color: ink,
              }}
            >
              PRATEEQ
            </span>

            <div
              style={{
                width: '44px',
                height: '3px',
                backgroundColor: rose,
                marginTop: '22px',
                marginBottom: '20px',
                display: 'flex',
              }}
            />

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                fontFamily: 'Lora',
                fontWeight: 400,
                fontSize: '23px',
                lineHeight: 1.42,
                color: mutedInk,
              }}
            >
              <span>Forward Deployed AI Engineer</span>
              <span>&amp; Solutions Architect</span>
            </div>

            {/* Quiet Pillar Index */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginTop: '26px',
              }}
            >
              {PILLARS.map((pillar) => (
                <div
                  key={pillar.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px',
                  }}
                >
                  <div
                    style={{
                      width: '6.5px',
                      height: '6.5px',
                      borderRadius: '9999px',
                      backgroundColor: pillar.dot,
                      display: 'flex',
                    }}
                  />
                  <span
                    style={{
                      fontFamily: 'JetBrainsMono',
                      fontWeight: 700,
                      fontSize: '12px',
                      letterSpacing: '0.06em',
                      color: ink,
                    }}
                  >
                    {pillar.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Signature */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '22px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontFamily: 'JetBrainsMono',
                fontWeight: 700,
                fontSize: '15px',
                letterSpacing: '0.03em',
                color: ink,
              }}
            >
              <span style={{ color: rose }}>&gt;</span>
              <span>prateeq.in</span>
            </div>

            <div
              style={{
                width: '1px',
                height: '14px',
                backgroundColor: 'rgba(43,43,54,0.22)',
                display: 'flex',
              }}
            />

            <span
              style={{
                fontFamily: 'JetBrainsMono',
                fontWeight: 400,
                fontSize: '13px',
                letterSpacing: '0.02em',
                color: 'rgba(43,43,54,0.62)',
              }}
            >
              Prateeq Sharma
            </span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        {
          name: 'PlayfairDisplay',
          data: playfairBold,
          style: 'normal',
          weight: 700,
        },
        {
          name: 'Lora',
          data: loraRegular,
          style: 'normal',
          weight: 400,
        },
        {
          name: 'JetBrainsMono',
          data: jetbrainsBold,
          style: 'normal',
          weight: 700,
        },
        {
          name: 'JetBrainsMono',
          data: jetbrainsRegular,
          style: 'normal',
          weight: 400,
        },
      ],
    }
  );
}
