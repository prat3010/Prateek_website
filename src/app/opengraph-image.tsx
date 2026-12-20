import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const runtime = 'nodejs';
export const alt = 'PRATEEQ — AI Engineer & Solutions Architect';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const [playfairBold, loraRegular, jetbrainsBold, islandBuf] = await Promise.all([
    readFile(join(process.cwd(), 'public/fonts/PlayfairDisplay-Bold.ttf')),
    readFile(join(process.cwd(), 'public/fonts/Lora-Regular.ttf')),
    readFile(join(process.cwd(), 'public/fonts/JetBrainsMono-Bold.ttf')),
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
        {/* Bespoke isometric studio illustration framed cleanly inside the card */}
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

        {/* Left Minimal Typography Column */}
        <div
          style={{
            position: 'relative',
            width: '50%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '68px 0 64px 72px',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', height: '16px' }} />

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: '-8px',
            }}
          >
            <span
              style={{
                fontFamily: 'PlayfairDisplay',
                fontWeight: 700,
                fontSize: '98px',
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
                marginTop: '24px',
                marginBottom: '22px',
                display: 'flex',
              }}
            />

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                fontFamily: 'Lora',
                fontWeight: 400,
                fontSize: '25px',
                lineHeight: 1.4,
                color: mutedInk,
              }}
            >
              <span>AI Engineer &amp;</span>
              <span>Solutions Architect</span>
            </div>
          </div>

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
      ],
    }
  );
}
