import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import type { ChangedField } from '@/components/place-change';
import {
  calendarDateText,
  isOutOfSeason,
  outdoorSeasonText,
  pastMeetupsText,
  type PastMeetup,
  type Place,
  type PlaceAttributes,
  type PlaceChange,
  type PlaceImage,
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

const TILE_NAMES: Record<TileAttribute, string> = {
  rainShelter: 'Rain shelter',
  seating: 'Somewhere to sit',
  toiletOrCafe: 'Toilet or cafe nearby',
  transportStop: 'Transport stop nearby',
};

const TILE_ICONS: Record<TileAttribute, IconName> = {
  rainShelter: 'umbrella',
  seating: 'chair',
  toiletOrCafe: 'coffee',
  transportStop: 'tram',
};

function tilesFor(attributes: PlaceAttributes): Tile[] {
  return (['rainShelter', 'seating', 'toiletOrCafe', 'transportStop'] as const).map((attribute) =>
    tile(attributes, attribute, TILE_ICONS[attribute], TILE_NAMES[attribute]),
  );
}

/** Indoor or outdoor and the season it gives (ADR-0007), in one line under the name. */
function kindAndSeasonText({ indoorOutdoor }: PlaceAttributes): string {
  if (indoorOutdoor === 'indoor') return 'Indoor · All year';
  if (indoorOutdoor === 'outdoor') return `Outdoor · ${outdoorSeasonText()} only`;
  return 'Indoor or outdoor not known yet';
}

/** What a suggestion is for, so nobody takes it for another one. An attribute's name is right beside its note. */
export const SUGGESTED_TEXT: Partial<Record<ChangedField['field'], string>> = {
  name: 'New name',
  address: 'New address',
  description: 'New description',
  point: 'New point on the map',
};

/** What this person suggested for one field, which only they see until an Organizer approves it. */
function SuggestionNote({ suggested }: { suggested: ChangedField | undefined }) {
  if (!suggested) return null;
  return (
    <p className="suggestion-note">
      {SUGGESTED_TEXT[suggested.field] ?? 'New value'} you suggested: <strong>{suggested.to}</strong>, waiting for approval
    </p>
  );
}

function AttributeTile({
  tile,
  setAttribute,
  suggested,
}: {
  tile: Tile;
  setAttribute?: SetAttributeAction;
  suggested?: ChangedField;
}) {
  const text = STATE_TEXT[tile.state];
  return (
    <li className={`tile tile-${tile.state}`}>
      <Icon name={tile.icon} />
      <span className="tile-name">{tile.name}</span>
      <span className="tile-value" aria-hidden="true">
        {text.shown}
      </span>
      <span className="visually-hidden">: {text.spoken}</span>
      <SuggestionNote suggested={suggested} />
      {setAttribute && !suggested && (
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
 * One attribute as the edit form asks for it: its field name, what it is called, its icon
 * (the four tiles), and its choices, each with what it shows and what a screen reader says.
 */
export type AttributeField = {
  attribute: keyof PlaceAttributes;
  name: string;
  icon?: IconName;
  choices: { value: string; shown: string; spoken: string }[];
};

/** Indoor or outdoor, as the edit form asks for it, in the line under the name. */
export const INDOOR_OUTDOOR_FIELD: AttributeField = {
  attribute: 'indoorOutdoor',
  name: 'Indoor or outdoor',
  choices: INDOOR_OUTDOOR_CHOICES,
};

/** The four tiles, as the edit form asks for them: the same tiles as on the card. */
export const TILE_FIELDS: AttributeField[] = TILE_ATTRIBUTES.map((attribute) => ({
  attribute,
  name: TILE_NAMES[attribute],
  icon: TILE_ICONS[attribute],
  choices: TILE_CHOICES,
}));

/** All five attributes, in the order the card shows them. */
export const ATTRIBUTE_FIELDS: AttributeField[] = [INDOOR_OUTDOOR_FIELD, ...TILE_FIELDS];

/** The value an edit form field currently has, as the word it sends. */
export function attributeFieldValue(attributes: PlaceAttributes, attribute: keyof PlaceAttributes): string {
  const value = attributes[attribute];
  if (value === null) return 'unknown';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return value;
}

/**
 * All five attributes as the edit form sends them, each "not known yet" included; null for
 * a form the card's fields never send.
 */
export function attributesFromForm(formData: FormData): PlaceAttributes | null {
  const read: Partial<Record<keyof PlaceAttributes, unknown>> = {};
  for (const { attribute } of ATTRIBUTE_FIELDS) {
    const change = attributeChangeFromForm(withOne(attribute, String(formData.get(attribute) ?? '')));
    if (!change) return null;
    read[attribute] = change[attribute];
  }
  return read as PlaceAttributes;
}

function withOne(attribute: string, value: string): FormData {
  const data = new FormData();
  data.set('attribute', attribute);
  data.set('value', value);
  return data;
}

/**
 * Buttons that fill in an attribute not known yet, one press from the card. Changing a
 * known value is done on the edit page, so the card stays a card to read.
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
  if (current !== 'unknown') return null;
  return (
    <form action={action} className="attribute-choices">
      <input type="hidden" name="attribute" value={attribute} />
      {choices
        .filter((choice) => choice.value !== 'unknown')
        .map((choice) => (
          <button key={choice.value} type="submit" name="value" value={choice.value} aria-label={`${name}: ${choice.spoken}`}>
            {choice.shown}
          </button>
        ))}
    </form>
  );
}

/**
 * The image at the top of the card, always with its author's name (ADR-0008), or a shorter
 * empty slot. It is only shown here: it is changed in the edit form.
 */
export function PlaceImageSlot({ image, placeName }: { image: PlaceImage | null; placeName: string }) {
  if (!image) {
    return (
      <div className="place-image place-image-empty">
        <span className="round-icon">
          <Icon name="camera" size={20} />
        </span>
        <span>No image yet</span>
      </div>
    );
  }
  return (
    <figure className="place-image place-image-shown">
      {/* A stored image is already reduced (issue #11), so it needs no resizing service in front of it. */}
      <img src={image.url} alt={placeName} />
      <figcaption>by {image.author}</figcaption>
    </figure>
  );
}

/** The image this person suggested, small under the current one, which stays until an Organizer approves it. */
function SuggestedImageNote({ image }: { image: PlaceImage }) {
  return (
    <div className="suggestion-note suggested-image">
      <img src={image.url} alt="" />
      <p>
        New image you suggested, <strong>by {image.author}</strong>, waiting for approval
      </p>
    </div>
  );
}

/** The Place card: image slot, name, indoor or outdoor with its season, attribute tiles, description, Past meetups. */
export function PlaceCard({
  place,
  today,
  setAttribute,
  editHref,
  suggestedFields = [],
  suggestedImage = null,
}: {
  place: Place;
  today: Date;
  /** Given only to someone who may set attributes; without it the card is for reading. */
  setAttribute?: SetAttributeAction;
  /** The page that edits the Place's name, point and description, for someone who may. */
  editHref?: string;
  /** What the person looking has suggested and an Organizer has not approved yet (ADR-0009). */
  suggestedFields?: ChangedField[];
  /** The image they have suggested, waiting too. */
  suggestedImage?: PlaceImage | null;
}) {
  const tiles = tilesFor(place.attributes);
  const suggested = (field: ChangedField['field']) => suggestedFields.find((changed) => changed.field === field);
  return (
    <article className="place-card">
      <div className="card-block place-intro">
        <PlaceImageSlot image={place.image} placeName={place.name} />
        {suggestedImage && <SuggestedImageNote image={suggestedImage} />}
        {/* Only its author and Organizers can see a pending Place; the mark tells them it is not public yet. */}
        {place.status === 'pending' && <p className="waiting-mark">Waiting for approval</p>}
        <div className="place-title">
          <h1>{place.name}</h1>
          {editHref && (
            // Up here, under the image, it is seen without scrolling the card.
            <Link href={editHref} className="round-icon edit-place" aria-label="Edit Place" title="Edit Place">
              <Icon name="pencil" size={18} />
            </Link>
          )}
        </div>
        <SuggestionNote suggested={suggested('name')} />
        {/* Right under the name: what tells two Places of one name apart. */}
        {place.address && <address className="place-address">{place.address}</address>}
        <SuggestionNote suggested={suggested('address')} />
        <SuggestionNote suggested={suggested('point')} />
        <div className="place-kind">
          <p>{kindAndSeasonText(place.attributes)}</p>
          {setAttribute && !suggested('indoorOutdoor') && (
            <AttributeChoices
              action={setAttribute}
              attribute="indoorOutdoor"
              name="Indoor or outdoor"
              current={place.attributes.indoorOutdoor ?? 'unknown'}
              choices={INDOOR_OUTDOOR_CHOICES}
            />
          )}
        </div>
        <SuggestionNote suggested={suggested('indoorOutdoor')} />
        {place.description && <p className="description">{place.description}</p>}
        <SuggestionNote suggested={suggested('description')} />
      </div>

      {isOutOfSeason(place.attributes.indoorOutdoor, today) && (
        <p className="season-note">
          <Icon name="calendar" size={16} />
          Out of season now — outdoor meetups run {outdoorSeasonText()}.
        </p>
      )}

      <ul className="tiles" aria-label="Place attributes">
        {tiles.map((t) => (
          <AttributeTile key={t.name} tile={t} setAttribute={setAttribute} suggested={suggested(t.attribute)} />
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
                  <Icon name="instagram" size={13} />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
