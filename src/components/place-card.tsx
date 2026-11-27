import { Icon, type IconName } from '@/components/icons';
import {
  calendarDateText,
  isOutOfSeason,
  outdoorSeasonText,
  pastMeetupsText,
  type PastMeetup,
  type Place,
  type PlaceAttributes,
} from '@/lib/place-library';

type TileState = 'yes' | 'no' | 'unknown';

type Tile = { icon: IconName; name: string; state: TileState };

const STATE_TEXT: Record<TileState, { shown: string; spoken: string }> = {
  yes: { shown: 'Yes', spoken: 'yes' },
  no: { shown: 'No', spoken: 'no' },
  unknown: { shown: '?', spoken: 'not known yet' },
};

function tile(icon: IconName, name: string, value: boolean | null): Tile {
  return { icon, name, state: value === null ? 'unknown' : value ? 'yes' : 'no' };
}

function tilesFor({ rainShelter, seating, toiletOrCafe, transportStop }: PlaceAttributes): Tile[] {
  return [
    tile('umbrella', 'Rain shelter', rainShelter),
    tile('chair', 'Somewhere to sit', seating),
    tile('coffee', 'Toilet or cafe nearby', toiletOrCafe),
    tile('tram', 'Transport stop nearby', transportStop),
  ];
}

/** Indoor or outdoor and the season it gives (ADR-0007), in one line under the name. */
function kindAndSeasonText({ indoorOutdoor }: PlaceAttributes): string {
  if (indoorOutdoor === 'indoor') return 'Indoor · All year';
  if (indoorOutdoor === 'outdoor') return `Outdoor · ${outdoorSeasonText()} only`;
  return 'Indoor or outdoor not known yet';
}

function AttributeTile({ tile }: { tile: Tile }) {
  const text = STATE_TEXT[tile.state];
  return (
    <li className={`tile tile-${tile.state}`}>
      <Icon name={tile.icon} />
      <span className="tile-name">{tile.name}</span>
      <span className="tile-value" aria-hidden="true">
        {text.shown}
      </span>
      <span className="visually-hidden">: {text.spoken}</span>
    </li>
  );
}

/** The Place card: image slot, name, indoor or outdoor with its season, attribute tiles, description, Past meetups. */
export function PlaceCard({ place, today }: { place: Place; today: Date }) {
  const tiles = tilesFor(place.attributes);
  return (
    <article className="place-card">
      <div className="card-block place-intro">
        <div className="place-image place-image-empty">
          <span className="round-icon">
            <Icon name="camera" size={20} />
          </span>
          <span>No image yet</span>
        </div>
        <h1>{place.name}</h1>
        <p className="place-kind">{kindAndSeasonText(place.attributes)}</p>
        {place.description && <p className="description">{place.description}</p>}
      </div>

      {isOutOfSeason(place.attributes.indoorOutdoor, today) && (
        <p className="season-note">
          <Icon name="calendar" size={16} />
          Out of season now — outdoor meetups run {outdoorSeasonText()}.
        </p>
      )}

      <ul className="tiles" aria-label="Place attributes">
        {tiles.map((t) => (
          <AttributeTile key={t.name} tile={t} />
        ))}
      </ul>
      {tiles.some((t) => t.state === 'unknown') && (
        <p className="legend">
          <span className="legend-mark" aria-hidden="true">
            ?
          </span>
          not known yet
        </p>
      )}

      <PastMeetups pastMeetups={place.pastMeetups} />
    </article>
  );
}

/** The club's history at the Place: how many times, when last, and every date. */
function PastMeetups({ pastMeetups }: { pastMeetups: PastMeetup[] }) {
  // The library gives them newest first.
  const last = pastMeetups[0];
  return (
    <section className="card-block past-meetups" aria-labelledby="past-meetups-heading">
      <div className="past-meetups-head">
        {last && (
          <span className="past-meetups-count" aria-hidden="true">
            {pastMeetups.length}
          </span>
        )}
        <div>
          <h2 id="past-meetups-heading">Past meetups</h2>
          {last ? (
            <>
              <p className="past-meetups-last" aria-hidden="true">
                last on {calendarDateText(last.date)}
              </p>
              <p className="visually-hidden">{pastMeetupsText(pastMeetups.length, last.date)}</p>
            </>
          ) : (
            <p className="past-meetups-last">{pastMeetupsText(0, null)}</p>
          )}
        </div>
      </div>
      {last && (
        <ul aria-label="Past meetups">
          {pastMeetups.map((meetup) => (
            <li key={meetup.date}>
              <time dateTime={meetup.date}>{calendarDateText(meetup.date)}</time>
              {meetup.instagramUrl && (
                <a
                  className="round-icon"
                  href={meetup.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${calendarDateText(meetup.date)} on Instagram`}
                >
                  <Icon name="instagram" size={16} />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
