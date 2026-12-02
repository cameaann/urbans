import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import {
  calendarDateText,
  isOutOfSeason,
  outdoorSeasonText,
  pastMeetupsText,
  type PastMeetup,
  type Place,
  type PlaceAttributes,
  type PlaceChange,
} from '@/lib/place-library';

type TileState = 'yes' | 'no' | 'unknown';

/** The four yes-or-no attributes, which show as tiles. */
type TileAttribute = Exclude<keyof PlaceAttributes, 'indoorOutdoor'>;

type Tile = { attribute: TileAttribute; icon: IconName; name: string; state: TileState };

/** A form action that sets one Place attribute; it reads the form with attributeChangeFromForm. */
export type SetAttributeAction = (formData: FormData) => void | Promise<void>;

const STATE_TEXT: Record<TileState, { shown: string; spoken: string }> = {
  yes: { shown: 'Yes', spoken: 'yes' },
  no: { shown: 'No', spoken: 'no' },
  unknown: { shown: '?', spoken: 'not known yet' },
};

function tile(attributes: PlaceAttributes, attribute: TileAttribute, icon: IconName, name: string): Tile {
  const value = attributes[attribute];
  return { attribute, icon, name, state: value === null ? 'unknown' : value ? 'yes' : 'no' };
}

function tilesFor(attributes: PlaceAttributes): Tile[] {
  return [
    tile(attributes, 'rainShelter', 'umbrella', 'Rain shelter'),
    tile(attributes, 'seating', 'chair', 'Somewhere to sit'),
    tile(attributes, 'toiletOrCafe', 'coffee', 'Toilet or cafe nearby'),
    tile(attributes, 'transportStop', 'tram', 'Transport stop nearby'),
  ];
}

/** Indoor or outdoor and the season it gives (ADR-0007), in one line under the name. */
function kindAndSeasonText({ indoorOutdoor }: PlaceAttributes): string {
  if (indoorOutdoor === 'indoor') return 'Indoor · All year';
  if (indoorOutdoor === 'outdoor') return `Outdoor · ${outdoorSeasonText()} only`;
  return 'Indoor or outdoor not known yet';
}

function AttributeTile({ tile, setAttribute }: { tile: Tile; setAttribute?: SetAttributeAction }) {
  const text = STATE_TEXT[tile.state];
  return (
    <li className={`tile tile-${tile.state}`}>
      <Icon name={tile.icon} />
      <span className="tile-name">{tile.name}</span>
      <span className="tile-value" aria-hidden="true">
        {text.shown}
      </span>
      <span className="visually-hidden">: {text.spoken}</span>
      {setAttribute && (
        <AttributeChoices
          action={setAttribute}
          attribute={tile.attribute}
          name={tile.name}
          current={tile.state}
          choices={TILE_CHOICES}
        />
      )}
    </li>
  );
}

/** One button: the word the form sends, what it shows and says, and the attribute value it stands for. */
type Choice = { value: string; shown: string; spoken: string; setsTo: PlaceAttributes[keyof PlaceAttributes] };

const TILE_SETS_TO: Record<TileState, boolean | null> = { yes: true, no: false, unknown: null };

const TILE_CHOICES: Choice[] = (['yes', 'no', 'unknown'] as const).map((value) => ({
  value,
  ...STATE_TEXT[value],
  setsTo: TILE_SETS_TO[value],
}));

const INDOOR_OUTDOOR_CHOICES: Choice[] = [
  { value: 'indoor', shown: 'Indoor', spoken: 'indoor', setsTo: 'indoor' },
  { value: 'outdoor', shown: 'Outdoor', spoken: 'outdoor', setsTo: 'outdoor' },
  { value: 'unknown', shown: 'Not known yet', spoken: 'not known yet', setsTo: null },
];

const TILE_ATTRIBUTES: TileAttribute[] = ['rainShelter', 'seating', 'toiletOrCafe', 'transportStop'];

/**
 * The one-attribute change a Place card button asks for. The card decides what its
 * forms send, so reading them back lives here too. Null for a form the card never sends.
 */
export function attributeChangeFromForm(formData: FormData): PlaceChange | null {
  const attribute = String(formData.get('attribute') ?? '');
  const value = String(formData.get('value') ?? '');
  const choices =
    attribute === 'indoorOutdoor'
      ? INDOOR_OUTDOOR_CHOICES
      : (TILE_ATTRIBUTES as string[]).includes(attribute)
        ? TILE_CHOICES
        : [];
  const choice = choices.find((c) => c.value === value);
  return choice ? { [attribute]: choice.setsTo } : null;
}

/**
 * Buttons that set one attribute. "Not known yet" shows them at once, so filling it in
 * is one press; a known value hides them behind "Change", so the card stays calm.
 * The value the attribute already has is not offered.
 */
function AttributeChoices({
  action,
  attribute,
  name,
  current,
  choices,
}: {
  action: SetAttributeAction;
  attribute: keyof PlaceAttributes;
  name: string;
  current: string;
  choices: Choice[];
}) {
  const form = (
    <form action={action} className="attribute-choices">
      <input type="hidden" name="attribute" value={attribute} />
      {choices
        .filter((choice) => choice.value !== current)
        .map((choice) => (
          <button key={choice.value} type="submit" name="value" value={choice.value} aria-label={`${name}: ${choice.spoken}`}>
            {choice.shown}
          </button>
        ))}
    </form>
  );
  if (current === 'unknown') return form;
  return (
    <details className="attribute-change">
      <summary aria-label={`Change ${name}`}>Change</summary>
      {form}
    </details>
  );
}

/** The Place card: image slot, name, indoor or outdoor with its season, attribute tiles, description, Past meetups. */
export function PlaceCard({
  place,
  today,
  setAttribute,
  editHref,
}: {
  place: Place;
  today: Date;
  /** Given only to someone who may set attributes; without it the card is for reading. */
  setAttribute?: SetAttributeAction;
  /** The page that edits the Place's name, point and description, for someone who may. */
  editHref?: string;
}) {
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
        <div className="place-title">
          <h1>{place.name}</h1>
          {editHref && (
            // Up here, under the image, it is seen without scrolling the card.
            <Link href={editHref} className="round-icon edit-place" aria-label="Edit Place" title="Edit Place">
              <Icon name="pencil" size={18} />
            </Link>
          )}
        </div>
        {/* Right under the name: what tells two Places of one name apart. */}
        {place.address && <address className="place-address">{place.address}</address>}
        <div className="place-kind">
          <p>{kindAndSeasonText(place.attributes)}</p>
          {setAttribute && (
            <AttributeChoices
              action={setAttribute}
              attribute="indoorOutdoor"
              name="Indoor or outdoor"
              current={place.attributes.indoorOutdoor ?? 'unknown'}
              choices={INDOOR_OUTDOOR_CHOICES}
            />
          )}
        </div>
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
          <AttributeTile key={t.name} tile={t} setAttribute={setAttribute} />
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
