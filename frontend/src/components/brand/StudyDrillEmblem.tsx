import { memo, useId } from 'react';
import { cn } from '@/engine/theme';
import { EMBLEM_DRAGON_OVERLAY_PATHS } from './artwork/emblemDragonOverlay';

export type EmblemMode = 'static' | 'splash' | 'loader' | 'flame';
export type EmblemVariant = 'classic' | 'heraldic';

export interface StudyDrillEmblemProps {
  /** Height in pixels (width scales proportionally from the 1016x1472 viewBox). */
  height?: number;
  mode?: EmblemMode;
  /** Visual coat: 'classic' emerald flame, or 'heraldic' golden-dragon book crest + emerald-gold flame. */
  variant?: EmblemVariant;
  /** Hides the top flame (e.g. while carried to the beacon tower or awaiting boot ignition). */
  flameHidden?: boolean;
  /** Hides the golden dragon cover crest until imprinted during the heraldic boot sequence. */
  crestHidden?: boolean;
  className?: string;
  showEmbers?: boolean;
}

/**
 * Full-geometry layered SVG StudyDrill brand mark derived from the canonical logo.
 * Each structural group (spiral drill, book cover wings, pages, 3-layer flame)
 * has dedicated CSS classes for GPU-accelerated choreography and living flame motion.
 */
export const StudyDrillEmblem = memo(function StudyDrillEmblem({
  height = 148,
  mode = 'static',
  variant = 'classic',
  flameHidden = false,
  crestHidden = false,
  className,
  showEmbers = false,
}: StudyDrillEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const g = (n: number) => `sd-grad-${uid}-${n}`;
  const coverClipId = `sd-cover-clip-${uid}`;
  const spineShadeId = `sd-spine-shade-${uid}`;
  const coverLightId = `sd-cover-light-${uid}`;
  const isHeraldic = variant === 'heraldic';
  const width = Math.round(height * (1016 / 1472));

  return (
    <svg
      width={width}
      height={height}
      viewBox="-40 -90 1096 1580"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-variant={variant}
      className={cn(
        'sd-emblem block shrink-0 overflow-visible',
        mode === 'splash' && 'sd-emblem--splash',
        mode === 'loader' && 'sd-emblem--loader',
        mode === 'flame' && 'sd-emblem--flame',
        isHeraldic && 'sd-emblem--heraldic',
        className
      )}
    >
      <g className="sd-emblem-root">
        {/* Back Spiral Ribbons */}
        <g className="sd-emblem-spiral-back">
          <path
            d="M180 692C248 640 372 604 500 632C640 660 772 696 820 760C856 804 832 848 784 888L712 892C692 856 608 828 504 804C384 776 268 752 180 692Z"
            fill="#047857"
          />
          <path
            d="M260 864C320 900 412 924 504 948C612 976 688 1008 712 1060C724 1084 716 1108 688 1128L616 1140C608 1108 500 1080 416 1052C348 1032 284 1016 248 988C208 956 212 900 260 864Z"
            fill="#047857"
          />
          <path
            d="M360 1100C408 1144 484 1168 536 1192C592 1216 608 1256 584 1296L496 1356C484 1296 452 1252 388 1228C336 1208 316 1156 360 1100Z"
            fill="#047857"
          />
          <path
            d="M444 1292C480 1264 520 1248 568 1240C588 1260 596 1284 588 1312L524 1356H452C440 1336 436 1316 444 1292Z"
            fill="#064E3B"
          />
          <path
            d="M192 692C252 652 344 620 428 600L508 636C628 664 772 704 820 756C724 788 632 816 580 824C452 788 312 760 192 692Z"
            fill="#064E3B"
          />
          <path
            d="M260 864C300 888 348 900 380 912C332 924 284 936 268 964C260 980 268 996 284 1008C216 980 200 916 260 864Z"
            fill="#064E3B"
          />
          <path
            d="M360 1100C380 1120 404 1136 428 1148C380 1156 352 1184 380 1224C328 1204 320 1144 360 1100Z"
            fill="#064E3B"
          />
        </g>

        {/* Left Book Pages */}
        <g className="sd-emblem-pages-left">
          <path
            d="M508 504C456 380 340 264 176 208L182 308C304 340 416 408 508 504Z"
            fill="white"
            strokeWidth="22"
            stroke="#064E3B"
          />
          <path
            d="M200 288C328 332 428 412 476 472C400 408 296 340 201.2 316L200 288Z"
            fill={`url(#${g(0)})`}
          />
          <path
            d="M508 520C424 400 276 308 68 276L86 384C224 400 364 452 444 508C464 522 488 528 508 520Z"
            fill="white"
            strokeWidth="22"
            stroke="#064E3B"
          />
          <path
            d="M94 340C244 360 404 440 480 516C400 468 240 408 100 388L94 340Z"
            fill={`url(#${g(1)})`}
          />
        </g>

        {/* Right Book Pages */}
        <g className="sd-emblem-pages-right">
          <path
            d="M508 504C560 380 676 264 840 208L834 308C712 340 600 408 508 504Z"
            fill="white"
            strokeWidth="22"
            stroke="#064E3B"
          />
          <path
            d="M816 288C688 332 588 412 540 472C616 408 720 340 814.8 316L816 288Z"
            fill={`url(#${g(2)})`}
          />
          <path
            d="M508 520C592 400 740 308 948 276L930 384C792 400 652 452 572 508C552 522 528 528 508 520Z"
            fill="white"
            strokeWidth="22"
            stroke="#064E3B"
          />
          <path
            d="M922 340C772 360 612 440 536 516C616 468 776 408 916 388L922 340Z"
            fill={`url(#${g(3)})`}
          />
        </g>

        {/* Book Cover Wings & Spine */}
        <g className="sd-emblem-cover">
          <path
            d="M0 364C196 372 340 420 444 496C468 512 488 520 508 520C528 520 548 512 572 496C676 420 820 372 1016 364L920 652C914.667 668 902.667 680 884 688C780 724 660 760 508 780C356 760 236 724 132 688C113.333 680 101.333 668 96 652L0 364Z"
            fill="#064E3B"
          />
          <path
            d="M26 388C192 396 332 440 434 508C422 556 400 600 360 624C312 648 248 664 200 692L128 668C122.667 665.333 118.667 658.667 116 648L26 388Z"
            fill={`url(#${g(4)})`}
          />
          {isHeraldic ? (
            <g
              className={cn(
                'sd-emblem-dragon-crest',
                crestHidden && 'sd-emblem-dragon-crest--hidden'
              )}
              clipPath={`url(#${coverClipId})`}
              style={{ isolation: 'isolate' }}
            >
              <g opacity="0.93">
                {EMBLEM_DRAGON_OVERLAY_PATHS.map((shape, index) => (
                  <path key={index} d={shape.d} fill={shape.fill} />
                ))}
              </g>
              <rect
                x="0"
                y="380"
                width="450"
                height="300"
                fill={`url(#${spineShadeId})`}
                style={{ mixBlendMode: 'multiply' }}
              />
              <rect
                x="0"
                y="380"
                width="450"
                height="300"
                fill={`url(#${coverLightId})`}
                style={{ mixBlendMode: 'screen' }}
              />
            </g>
          ) : null}
          <path
            d="M990 388C824 396 684 440 582 508C594 556 616 600 656 624C704 648 768 664 816 692L888 668C893.333 665.333 897.333 658.667 900 648L990 388Z"
            fill={`url(#${g(5)})`}
          />
          <path
            d="M444 520C468 534 488 540 508 540C528 540 548 534 572 520L556 668L508 688L460 668L444 520Z"
            fill={`url(#${g(6)})`}
          />
        </g>

        {/* Drill Tip */}
        <path
          className="sd-emblem-tip"
          d="M590 1280C592 1308 574 1344 556 1380L508 1472L456 1368C444 1336 496 1300 590 1280Z"
          fill={`url(#${g(7)})`}
        />

        {/* Front Spiral Ribbons + Energy Highlights */}
        <g className="sd-emblem-spiral-front">
          <g className="sd-emblem-ribbon sd-emblem-ribbon-1">
            <path
              d="M1012 376L920 664C916 674.667 908 682 896 686C752 740 580 772 424 828C316 864 180 916 248 988C208 964 188 924 168 868C132 776 228 704 420 648C624 596 972 516 1012 376Z"
              fill={`url(#${g(8)})`}
            />
            <path
              d="M840 524C780 628 704 680 580 708C392 752 304 780 232 852C204 880 188 912 192 928C182 908 176 888 168 868C132 776 228 704 420 648C560 612 720 572 840 524Z"
              fill={`url(#${g(9)})`}
            />
          </g>
          <g className="sd-emblem-ribbon sd-emblem-ribbon-2">
            <path
              d="M820 760C856 792 864 828 840 880C824 932 808 964 764 988C680 1036 556 1060 460 1096C380 1128 300 1172 364 1216C332 1204 308 1160 296 1120C272 1056 320 1008 404 976C480 948 576 924 660 900C736 880 832 828 820 760Z"
              fill={`url(#${g(10)})`}
            />
            <path
              d="M832 800C824 892 744 940 648 968C540 1000 440 1020 372 1068C332 1096 308 1132 320 1168C308 1152 300 1136 296 1120C272 1056 320 1008 404 976C480 948 576 924 660 900C736 880 816 836 832 800Z"
              fill={`url(#${g(11)})`}
            />
          </g>
          <g className="sd-emblem-ribbon sd-emblem-ribbon-3">
            <path
              d="M700 1044C728 1068 728 1092 712 1128L692 1180C680 1204 648 1220 592 1240C532 1264 452 1296 452 1356C436 1336 420 1308 428 1272C440 1216 516 1188 584 1156C636 1132 716 1100 700 1044Z"
              fill={`url(#${g(12)})`}
            />
            <path
              d="M708 1076C700 1136 644 1168 588 1188C508 1220 440 1244 428 1304C426 1294 426 1284 428 1272C440 1216 516 1188 584 1156C636 1132 696 1104 708 1076Z"
              fill={`url(#${g(13)})`}
            />
          </g>
        </g>

        {/* Living 3-Layer Flame (Classic Emerald-Mint or Heraldic Emerald x Gold) */}
        <g
          className={cn(
            'sd-emblem-flame transition-opacity duration-300',
            flameHidden && 'sd-emblem-flame--extinguished'
          )}
        >
          <ellipse
            className="sd-emblem-flame-glow"
            cx="508"
            cy={isHeraldic ? '190' : '210'}
            rx={isHeraldic ? '260' : '168'}
            ry={isHeraldic ? '280' : '188'}
            fill={`url(#${g(14)})`}
          />
          <path
            className="sd-emblem-flame-outer"
            d="M480 0C540 32 580 100 568 172C588 156 592 136 588 120C620 160 636 212 612 260C596 292 564 316 532 328C544 312 552 288 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C412 300 376 248 400 188C416 148 448 128 432 84C448 92 456 108 456 120C492 96 504 44 480 0Z"
            fill={isHeraldic ? '#065F46' : '#047857'}
          />
          <path
            className="sd-emblem-flame-middle"
            d="M480 0C532 28 564 80 556 136C552 168 544 188 556 200C572 192 584 172 588 156C612 216 596 276 538 322C550 300 552 284 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C444 308 412 276 412 228C412 176 452 148 480 104C508 64 496 28 480 0Z"
            fill="#10B981"
          />
          <path
            className="sd-emblem-flame-core"
            d="M516 84C536 136 520 164 520 196C520 228 540 248 564 232C564 268 552 300 538 322C550 300 552 284 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C444 304 424 260 448 216C468 180 516 156 516 84Z"
            fill={isHeraldic ? '#FCD34D' : '#5EEAD4'}
          />

          {showEmbers ? (
            <g className="sd-emblem-embers">
              <circle
                className="sd-ember sd-ember-1"
                cx="468"
                cy="118"
                r="15"
                fill={isHeraldic ? '#6EE7B7' : '#5EEAD4'}
              />
              <circle
                className="sd-ember sd-ember-2"
                cx="546"
                cy="96"
                r="12"
                fill={isHeraldic ? '#FBBF24' : '#34D399'}
              />
              <circle
                className="sd-ember sd-ember-3"
                cx="508"
                cy="48"
                r="14"
                fill={isHeraldic ? '#FDE68A' : '#A7F3D0'}
              />
              <circle
                className="sd-ember sd-ember-4"
                cx="424"
                cy="170"
                r="10"
                fill={isHeraldic ? '#6EE7B7' : '#34D399'}
              />
              <circle
                className="sd-ember sd-ember-5"
                cx="590"
                cy="152"
                r="11"
                fill={isHeraldic ? '#FBBF24' : '#5EEAD4'}
              />
              <circle
                className="sd-ember sd-ember-6"
                cx="520"
                cy="16"
                r="9"
                fill={isHeraldic ? '#FEF3C7' : '#CCFBF1'}
              />
              <circle
                className="sd-ember sd-ember-7"
                cx="442"
                cy="76"
                r="10"
                fill={isHeraldic ? '#A7F3D0' : '#A7F3D0'}
              />
              <circle
                className="sd-ember sd-ember-8"
                cx="576"
                cy="64"
                r="11"
                fill={isHeraldic ? '#FCD34D' : '#5EEAD4'}
              />
              <circle
                className="sd-ember sd-ember-9"
                cx="490"
                cy="144"
                r="8"
                fill={isHeraldic ? '#FEF3C7' : '#CCFBF1'}
              />
              <circle
                className="sd-ember sd-ember-10"
                cx="534"
                cy="134"
                r="9"
                fill={isHeraldic ? '#34D399' : '#34D399'}
              />
            </g>
          ) : null}
        </g>
      </g>

      <defs>
        <linearGradient id={g(0)} x1="200" y1="380" x2="476" y2="380" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#BEF1DE" />
        </linearGradient>
        <linearGradient id={g(1)} x1="94" y1="428" x2="480" y2="428" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#BEF1DE" />
        </linearGradient>
        <linearGradient id={g(2)} x1="540" y1="380" x2="816" y2="380" gradientUnits="userSpaceOnUse">
          <stop stopColor="#BEF1DE" />
          <stop offset="1" stopColor="white" />
        </linearGradient>
        <linearGradient id={g(3)} x1="536" y1="428" x2="922" y2="428" gradientUnits="userSpaceOnUse">
          <stop stopColor="#BEF1DE" />
          <stop offset="1" stopColor="white" />
        </linearGradient>
        <linearGradient id={g(4)} x1="26" y1="540" x2="434" y2="540" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="1" stopColor="#055B44" />
        </linearGradient>
        <linearGradient id={g(5)} x1="582" y1="540" x2="990" y2="540" gradientUnits="userSpaceOnUse">
          <stop stopColor="#055B44" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
        <linearGradient id={g(6)} x1="508" y1="520" x2="508" y2="688" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="1" stopColor="#055F46" />
        </linearGradient>
        <linearGradient id={g(7)} x1="454.294" y1="1376" x2="590.153" y2="1376" gradientUnits="userSpaceOnUse">
          <stop stopColor="#064E3B" />
          <stop offset="1" stopColor="#047454" />
        </linearGradient>
        <linearGradient id={g(8)} x1="160.542" y1="682" x2="1012" y2="682" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="1" stopColor="#0B9C6F" />
        </linearGradient>
        <linearGradient id={g(9)} x1="160.542" y1="726" x2="840" y2="726" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="0.68" stopColor="#2AC18C" />
          <stop offset="1" stopColor="#34D399" />
        </linearGradient>
        <linearGradient id={g(10)} x1="289.822" y1="988" x2="853.719" y2="988" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="1" stopColor="#0B9C6F" />
        </linearGradient>
        <linearGradient id={g(11)} x1="289.822" y1="984" x2="832" y2="984" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="0.68" stopColor="#2AC18C" />
          <stop offset="1" stopColor="#34D399" />
        </linearGradient>
        <linearGradient id={g(12)} x1="425.872" y1="1200" x2="722.811" y2="1200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="1" stopColor="#0B9C6F" />
        </linearGradient>
        <linearGradient id={g(13)} x1="426.5" y1="1190" x2="708" y2="1190" gradientUnits="userSpaceOnUse">
          <stop stopColor="#047857" />
          <stop offset="0.68" stopColor="#2AC18C" />
          <stop offset="1" stopColor="#34D399" />
        </linearGradient>
        <radialGradient id={g(14)} cx="50%" cy="50%" r="50%">
          {isHeraldic ? (
            <>
              <stop offset="0%" stopColor="#34D399" stopOpacity="0.72" />
              <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#5EEAD4" stopOpacity="0.65" />
              <stop offset="48%" stopColor="#10B981" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </>
          )}
        </radialGradient>
        {isHeraldic ? (
          <>
            <clipPath id={coverClipId}>
              <path d="M26 388C192 396 332 440 434 508C422 556 400 600 360 624C312 648 248 664 200 692L128 668C122.667 665.333 118.667 658.667 116 648L26 388Z" />
            </clipPath>
            <linearGradient id={spineShadeId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#000000" stopOpacity="0" />
              <stop offset="72%" stopColor="#000000" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.34" />
            </linearGradient>
            <linearGradient id={coverLightId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </>
        ) : null}
      </defs>
    </svg>
  );
});
