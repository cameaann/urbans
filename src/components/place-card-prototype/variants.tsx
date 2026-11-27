// PROTOTYPE (branch prototype/place-card-style) — throwaway.
// Question: the Place card looks old-fashioned (plain font, emoji icons, flat styling). What should it look like?
// Three restyles of the card, switchable via ?variant= on the real /places/[id] route, next to the current card ("now").
// The structure decided in the first prototype stays: image on top, name, attributes with yes / no / not known yet.
import { Fraunces, Instrument_Serif, Inter, Plus_Jakarta_Sans, Urbanist, Work_Sans } from 'next/font/google';
import {
  calendarDateText,
  isOutOfSeason,
  outdoorSeasonText,
  pastMeetupsText,
  seasonOf,
  type Place,
} from '@/lib/place-library';
import { Icon, type IconName } from './icons';
import './place-card-prototype.css';

const fraunces = Fraunces({ subsets: ['latin'], variable: '--f-fraunces', axes: ['SOFT', 'opsz'] });
const workSans = Work_Sans({ subsets: ['latin'], variable: '--f-work' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--f-jakarta' });
const instrument = Instrument_Serif({ subsets: ['latin'], weight: '400', variable: '--f-instrument' });
const inter = Inter({ subsets: ['latin'], variable: '--f-inter' });
const urbanist = Urbanist({ subsets: ['latin'], variable: '--f-urbanist' });

export const VARIANTS = [
  { key: 'now', name: 'Current card' },
  { key: 'D', name: 'Soft sage' },
  { key: 'A', name: 'Sketchbook' },
  { key: 'B', name: 'Photo-first app' },
  { key: 'C', name: 'Nordic editorial' },
] as const;
export type VariantKey = (typeof VARIANTS)[number]['key'];

type FactState = 'yes' | 'no' | 'unknown';
type Fact = { icon: IconName; label: string; state: FactState; text: string };

function yesNo(value: boolean | null, icon: IconName, label: string, yes: string, no: string): Fact {
  if (value === null) return { icon, label, state: 'unknown', text: 'Not known yet' };
  return { icon, label, state: value ? 'yes' : 'no', text: value ? yes : no };
}

function factsFor(place: Place): Fact[] {
  const { indoorOutdoor, rainShelter, seating, toiletOrCafe, transportStop } = place.attributes;
  const season = seasonOf(indoorOutdoor);
  return [
    indoorOutdoor === null
      ? { icon: 'building', label: 'Indoor or outdoor', state: 'unknown', text: 'Not known yet' }
      : {
          icon: indoorOutdoor === 'indoor' ? 'building' : 'tree',
          label: 'Indoor or outdoor',
          state: 'yes',
          text: indoorOutdoor === 'indoor' ? 'Indoor' : 'Outdoor',
        },
    yesNo(rainShelter, 'umbrella', 'Rain shelter', 'Rain shelter', 'No rain shelter'),
    yesNo(seating, 'chair', 'Seating', 'Somewhere to sit', 'Nowhere to sit'),
    yesNo(toiletOrCafe, 'coffee', 'Toilet or cafe', 'Toilet or cafe nearby', 'No toilet or cafe'),
    yesNo(transportStop, 'tram', 'Transport', 'Stop nearby', 'No stop nearby'),
    season === null
      ? { icon: 'calendar', label: 'Season', state: 'unknown', text: 'Not known yet' }
      : {
          icon: 'calendar',
          label: 'Season',
          state: 'yes',
          text: season === 'all-year' ? 'All year' : outdoorSeasonText(),
        },
  ];
}

const SAMPLE_PHOTO = '/prototype-place-card-sample.svg';

type Props = { place: Place; today: Date; photo: boolean };

/* ---------------- A: Sketchbook ---------------- */
// Warm paper, ink-line icons, a soft serif for the name; facts as hand-inked chips.

export function VariantA({ place, today, photo }: Props) {
  const outOfSeason = isOutOfSeason(place.attributes.indoorOutdoor, today);
  return (
    <article className={`pa ${fraunces.variable} ${workSans.variable}`}>
      <div className="pa-frame">
        {photo ? (
          <img className="pa-photo" src={SAMPLE_PHOTO} alt="" />
        ) : (
          <div className="pa-photo pa-photo-empty">
            <Icon name="camera" size={26} stroke={1.5} />
            <span>No sketch or photo yet</span>
          </div>
        )}
        {photo && <span className="pa-credit">Sketch by Anna K.</span>}
      </div>

      <h1 className="pa-name">{place.name}</h1>
      {outOfSeason && <p className="pa-note">Out of season now · outdoor meetups run {outdoorSeasonText()}</p>}

      <ul className="pa-chips" aria-label="Place attributes">
        {factsFor(place).map((f) => (
          <li key={f.label} className={`pa-chip pa-${f.state}`}>
            <Icon name={f.icon} size={18} stroke={1.6} />
            <span>{f.state === 'unknown' ? f.label : f.text}</span>
            {f.state === 'unknown' && <span className="pa-q">?</span>}
            {f.state === 'unknown' && <span className="visually-hidden">: not known yet</span>}
          </li>
        ))}
      </ul>

      {place.description && <p className="pa-desc">{place.description}</p>}

      <section className="pa-past">
        <h2>Past meetups</h2>
        <p className="pa-past-sum">{pastMeetupsText(place.pastMeetups.length, place.pastMeetups[0]?.date ?? null)}</p>
        <ul>
          {place.pastMeetups.map((m) => (
            <li key={m.date}>
              <time dateTime={m.date}>{calendarDateText(m.date)}</time>
              {m.instagramUrl && (
                <a href={m.instagramUrl} target="_blank" rel="noopener noreferrer">
                  <Icon name="instagram" size={15} stroke={1.6} /> sketches
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

/* ---------------- B: Photo-first app ---------------- */
// The name sits on the image; facts are compact pills in a wrap; past meetups as a dot timeline.

export function VariantB({ place, today, photo }: Props) {
  const outOfSeason = isOutOfSeason(place.attributes.indoorOutdoor, today);
  const facts = factsFor(place);
  const unknown = facts.filter((f) => f.state === 'unknown');
  return (
    <article className={`pb ${jakarta.variable}`}>
      <header className={`pb-hero ${photo ? '' : 'pb-hero-empty'}`}>
        {photo && <img src={SAMPLE_PHOTO} alt="" />}
        {!photo && (
          <span className="pb-hero-add">
            <Icon name="camera" size={18} /> No image yet
          </span>
        )}
        <div className="pb-hero-text">
          <p className="pb-kicker">
            {place.pastMeetups.length > 0
              ? `${place.pastMeetups.length} meetups · last ${calendarDateText(place.pastMeetups[0].date)}`
              : 'Not sketched here yet'}
          </p>
          <h1>{place.name}</h1>
        </div>
      </header>

      <div className="pb-body">
        {outOfSeason && (
          <p className="pb-note">
            <Icon name="calendar" size={16} /> Out of season — outdoor meetups run {outdoorSeasonText()}
          </p>
        )}

        <ul className="pb-pills" aria-label="Place attributes">
          {facts
            .filter((f) => f.state !== 'unknown')
            .map((f) => (
              <li key={f.label} className={`pb-pill pb-${f.state}`}>
                <Icon name={f.icon} size={16} stroke={2} />
                {f.text}
              </li>
            ))}
        </ul>
        {unknown.length > 0 && (
          <p className="pb-unknown">
            <Icon name="question" size={15} stroke={2} />
            Not known yet: {unknown.map((f) => f.label.toLowerCase()).join(', ')}
          </p>
        )}

        {place.description && <p className="pb-desc">{place.description}</p>}

        <section className="pb-past">
          <h2>Past meetups</h2>
          {place.pastMeetups.length === 0 ? (
            <p className="pb-muted">No past meetups yet</p>
          ) : (
            <ol className="pb-timeline">
              {place.pastMeetups.map((m) => (
                <li key={m.date}>
                  <time dateTime={m.date}>{calendarDateText(m.date)}</time>
                  {m.instagramUrl && (
                    <a href={m.instagramUrl} target="_blank" rel="noopener noreferrer">
                      <Icon name="instagram" size={14} stroke={2} /> Instagram
                    </a>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </article>
  );
}

/* ---------------- C: Nordic editorial ---------------- */
// Big serif name, small caps labels, facts as a ruled two-column table; quiet navy and off-white.

export function VariantC({ place, today, photo }: Props) {
  const outOfSeason = isOutOfSeason(place.attributes.indoorOutdoor, today);
  const byYear = new Map<string, Place['pastMeetups']>();
  for (const m of place.pastMeetups) {
    const year = m.date.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), m]);
  }
  return (
    <article className={`pc ${instrument.variable} ${inter.variable}`}>
      <p className="pc-eyebrow">Place · Helsinki</p>
      <h1 className="pc-name">{place.name}</h1>
      {place.description && <p className="pc-desc">{place.description}</p>}

      {photo ? (
        <figure className="pc-figure">
          <img src={SAMPLE_PHOTO} alt="" />
          <figcaption>Sketch by Anna K.</figcaption>
        </figure>
      ) : (
        <div className="pc-figure pc-figure-empty">No image yet</div>
      )}

      {outOfSeason && <p className="pc-note">Out of season now. Outdoor meetups run {outdoorSeasonText()}.</p>}

      <h2 className="pc-h2">At the place</h2>
      <dl className="pc-facts">
        {factsFor(place).map((f) => (
          <div key={f.label} className={`pc-row pc-${f.state}`}>
            <dt>
              <Icon name={f.icon} size={17} stroke={1.4} />
              {f.label}
            </dt>
            <dd>
              {f.state === 'yes' && f.text}
              {f.state === 'no' && <>No</>}
              {f.state === 'unknown' && <>Not known yet</>}
            </dd>
          </div>
        ))}
      </dl>

      <h2 className="pc-h2">Past meetups</h2>
      <p className="pc-past-sum">{pastMeetupsText(place.pastMeetups.length, place.pastMeetups[0]?.date ?? null)}</p>
      {[...byYear].map(([year, dates]) => (
        <div key={year} className="pc-year">
          <span>{year}</span>
          <span>
            {dates.map((m, i) => {
              const text = calendarDateText(m.date).replace(` ${year}`, '');
              return (
                <span key={m.date}>
                  {i > 0 && ' · '}
                  {m.instagramUrl ? (
                    <a href={m.instagramUrl} target="_blank" rel="noopener noreferrer">
                      {text}
                    </a>
                  ) : (
                    text
                  )}
                </span>
              );
            })}
          </span>
        </div>
      ))}
    </article>
  );
}

/* ---------------- D: Soft sage (from the user's reference picture) ---------------- */
// Sage gradient, frosted white blocks, rounded inset photo, geometric sans (Urbanist) at regular weight,
// thin line icons, big numbers in square tiles, a black block for the club's history.

export function VariantD({ place, today, photo }: Props) {
  const outOfSeason = isOutOfSeason(place.attributes.indoorOutdoor, today);
  const facts = factsFor(place);
  const [kind, season, ...rest] = [facts[0], facts[5], ...facts.slice(1, 5)];
  const subtitle = [kind, season].filter((f) => f.state !== 'unknown').map((f) => f.text).join(' · ');
  const last = place.pastMeetups[0];
  return (
    <article className={`pd ${urbanist.variable}`}>
      <div className="pd-block">
        {photo ? (
          <img className="pd-photo" src={SAMPLE_PHOTO} alt="" />
        ) : (
          <div className="pd-photo pd-photo-empty">
            <span className="pd-round">
              <Icon name="camera" size={20} stroke={1.4} />
            </span>
            No image yet
          </div>
        )}
        <h1 className="pd-name">{place.name}</h1>
        <p className="pd-sub">{subtitle || 'Indoor or outdoor: not known yet'}</p>
        {place.description && <p className="pd-desc">{place.description}</p>}
      </div>

      {outOfSeason && (
        <p className="pd-note">
          <Icon name="calendar" size={16} stroke={1.4} /> Out of season now · outdoor meetups run {outdoorSeasonText()}
        </p>
      )}

      <ul className="pd-tiles" aria-label="Place attributes">
        {rest.map((f) => (
          <li key={f.label} className={`pd-tile pd-${f.state}`}>
            <Icon name={f.icon} size={22} stroke={1.3} />
            <span className="pd-label">{f.label}</span>
            <span className="pd-value">
              {f.state === 'yes' ? 'Yes' : f.state === 'no' ? 'No' : '?'}
              {f.state === 'unknown' && <span className="visually-hidden"> not known yet</span>}
            </span>
          </li>
        ))}
      </ul>

      <section className="pd-past">
        <div className="pd-past-head">
          <span className="pd-past-number">{place.pastMeetups.length}</span>
          <span>
            {place.pastMeetups.length === 1 ? 'Past meetup' : 'Past meetups'}
            <br />
            <span className="pd-past-last">{last ? `last on ${calendarDateText(last.date)}` : 'not sketched here yet'}</span>
          </span>
        </div>
        {place.pastMeetups.length > 0 && (
          <ul>
            {place.pastMeetups.map((m) => (
              <li key={m.date}>
                <time dateTime={m.date}>{calendarDateText(m.date)}</time>
                {m.instagramUrl && (
                  <a href={m.instagramUrl} target="_blank" rel="noopener noreferrer" aria-label={`Sketches from ${calendarDateText(m.date)} on Instagram`}>
                    <Icon name="instagram" size={16} stroke={1.4} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

    </article>
  );
}
