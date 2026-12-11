import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './SetupPanel';

/** Models and algorithms directly used to build the generator, renderer, and scoring. */
const SOURCES = [
  { source: 'Dennison and Shea (1966), Reliability of visual estimates of grain abundance', use: 'How precise eye estimates are; the scoring analysis' },
  { source: 'Delesse principle (area share equals volume share)', use: 'Why a 2D cut can stand in for modal abundance' },
  { source: 'Øren and Bakke (2002), Process based reconstruction of sandstones and prediction of transport properties', use: 'Sandstone packing, cement overgrowth rims, and pore geometry' },
  { source: 'Powell (1979), A morphological classification of rock cleavage', use: 'Foliated rock fabrics: continuous schistosity vs. braided anastomosing domains and microlithons' },
  { source: 'Boullier and Bouchez (1978), Le quartz en rubans dans les mylonites', use: 'High-strain mylonitic ribbon aspect ratios (>10:1)' },
  { source: 'Marsh (1988), Crystal size distribution (CSD) in rocks: I. Theory', use: 'Porphyritic phenocryst exponential crystal size distributions' },
  { source: 'Morgan and Jerram (2006), On estimating crystal shape for crystal size distribution analysis', use: '2D random plane sections of 3D crystal habits (laths, tablets, prisms) in porphyries' },
  { source: 'Jerram, Cheadle and Philpotts (2003), Quantifying the building blocks of igneous rocks', use: 'Porphyry crystal clustering (glomerocrysts) and spatial distribution metrics' },
  { source: 'Manga (1998), Orientation distribution of microlites in obsidian', use: 'Jeffery-orbit flow-aligned microlite orientations and flow-band crystallinity contrast' },
  { source: 'Putnis (2009), Mineral replacement reactions', use: 'Pseudomorphic whole-crystal / whole-clast replacement and sharp localized alteration fronts' },
  { source: 'Shea et al. (2010), Textural studies of vesicles in volcanic rocks', use: 'Multi-scale vesicle size distributions and orthogonal shape metrics (regularity & elongation)' },
  { source: 'Blower, Keating, Mader and Phillips (2001, 2003), Vesicle size distributions', use: 'Space-filling power-law bubble size scaling (2D stereology) in basalt, scoria, and pumice' },
  { source: 'Mangan and Cashman (1996) & Castro et al. (2012), Bubble coalescence in scoria and silicic magmas', use: 'Size-selective septum rupture and concave-neck coalescence in scoria and vesicular basalt' },
  { source: 'Rust, Manga and Cashman (2003) & Wright, Roberts and Cashman (2006)', use: 'Capillary-scaled spindle vesicle shear (pure & simple shear) and sinuous tube pumice' },
  { source: 'Neuhoff, Fridriksson, Arnórsson and Bird (1999), Porosity evolution and mineral paragenesis in basaltic lavas', use: 'Uniform-thickness concentric mineral-lined vesicles, small-bubble occlusion, and zoned amygdales' },
  { source: 'Bourne, Kok, Roper and Spanjer (2020), Laguerre tessellations and polycrystalline microstructures', use: 'Prescribed-area Laguerre cells and polycrystal grain geometry' },
  { source: 'Neper and the polycrystal-modelling literature', use: 'Seriate grains (Laguerre cells)' },
  { source: "Bridson's Poisson-disk sampling, Lloyd relaxation", use: 'Grain seeds and smoothing' },
  { source: "Ottosson's OKLab colour space", use: 'Colour distances and lookalike pairs' },
];

function BookIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 4.25C6.75 3.25 4.75 2.75 2.25 2.75v9.5c2.5 0 4.5.5 5.75 1.5 1.25-1 3.25-1.5 5.75-1.5v-9.5c-2.5 0-4.5.5-5.75 1.5zM8 4.25v9.5" />
    </svg>
  );
}

/** Sources dialog: a popover under the header on desktop, a bottom sheet on the phone. */
function SourcesPanel({ phone, anchor, close }: { phone: boolean; anchor: HTMLElement | null; close: () => void }) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('.mt-setup-x')?.focus({ preventScroll: true });
    const body = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = body;
      anchor?.focus({ preventScroll: true });
    };
  }, [anchor]);

  const onKey = (e: ReactKeyboardEvent) => {
    // Keep the game's own keys out of the panel.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  return createPortal(
    <div className={`mt-setup-layer ${phone ? 'is-phone' : ''}`} onKeyDown={onKey}>
      <div className="mt-setup-backdrop" onClick={close} />
      <div ref={panel} className="mt-setup mt-sources" role="dialog" aria-modal="true" aria-labelledby="mt-sources-title">
        <div className="mt-setup-head">
          {phone && <span className="mt-setup-grab" aria-hidden="true" />}
          <h2 id="mt-sources-title">Engine &amp; sources</h2>
          <button type="button" className="mt-setup-x" aria-label="Close" onClick={close}>
            <CloseIcon />
          </button>
        </div>
        <div className="mt-setup-body">
          <figure className="mt-sources-showcase">
            <a href="./engine-showcase.webp" target="_blank" rel="noreferrer" title="Open full-resolution 12-rock engine showcase">
              <img
                src="./engine-showcase.webp"
                alt="Twelve representative rock microstructure demos synthesized by the Petrobiblos engine"
                loading="lazy"
              />
            </a>
            <figcaption>
              Twelve representative rock microstructures synthesized procedurally from seed by the underlying <b>Petrobiblos</b> physics engine (gen-v49). Every crystal, pore, vein, and foliation carries exact pixel-counted modal truth.
            </figcaption>
          </figure>
          <table className="mt-sources-table">
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Used for</th>
              </tr>
            </thead>
            <tbody>
              {SOURCES.map((s) => (
                <tr key={s.source}>
                  <td>{s.source}</td>
                  <td>{s.use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Book icon in the header that opens the Sources dialog. */
export default function SourcesButton({ phone }: { phone: boolean }) {
  const [open, setOpen] = useState(false);
  const [btn, setBtn] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button
        ref={setBtn}
        type="button"
        className="mt-icon-btn mt-sources-btn"
        aria-label="Sources"
        title="Sources"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <BookIcon />
      </button>
      {open && <SourcesPanel phone={phone} anchor={btn} close={() => setOpen(false)} />}
    </>
  );
}
