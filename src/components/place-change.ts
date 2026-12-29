import { ATTRIBUTE_FIELDS, attributeFieldValue } from '@/components/place-card';
import type { PlaceAttributes, PlaceChange, PlaceFormValues, Point } from '@/lib/place-library';

/** One changed field in words: what it is called, its value now, and the value suggested. */
export type ChangedField = {
  field: keyof PlaceAttributes | 'name' | 'address' | 'description' | 'point';
  label: string;
  /** Null when the value now has no words of its own: a point on the map. */
  from: string | null;
  to: string;
  /** Where the suggested point can be looked at on a map. */
  href?: string;
};

/**
 * What a change would do to a Place, in words, in the order the card shows the fields. A field
 * that already has the suggested value is left out: someone else's change got there first.
 */
export function changedFields(current: PlaceFormValues, change: PlaceChange): ChangedField[] {
  const fields: ChangedField[] = [];
  if (change.name !== undefined && change.name !== current.name) {
    fields.push({ field: 'name', label: 'Name', from: current.name, to: change.name });
  }
  if (change.address !== undefined && change.address !== current.address) {
    fields.push({ field: 'address', label: 'Address', from: current.address ?? 'None', to: change.address });
  }
  const point = { latitude: change.latitude ?? current.latitude, longitude: change.longitude ?? current.longitude };
  if (point.latitude !== current.latitude || point.longitude !== current.longitude) {
    fields.push({
      field: 'point',
      label: 'Point on the map',
      from: null,
      to: `moved by ${distanceText(metresBetween(current, point))}`,
      href: `https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=18/${point.latitude}/${point.longitude}`,
    });
  }
  if (change.description !== undefined && change.description !== current.description) {
    fields.push({ field: 'description', label: 'Description', from: current.description ?? 'None', to: change.description ?? 'None' });
  }
  const changedAttributes = { ...current.attributes, ...change } as PlaceAttributes;
  for (const { attribute, name, choices } of ATTRIBUTE_FIELDS) {
    if (changedAttributes[attribute] === current.attributes[attribute]) continue;
    const words = (attributes: PlaceAttributes) => {
      const value = attributeFieldValue(attributes, attribute);
      return capitalized(choices.find((choice) => choice.value === value)!.spoken);
    };
    fields.push({ field: attribute, label: name, from: words(current.attributes), to: words(changedAttributes) });
  }
  return fields;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Metres between two points, on a flat patch of the Earth: near enough to say how far a Place moves. */
function metresBetween(a: Point, b: Point): number {
  const metresPerDegree = 111320;
  return Math.hypot(
    (a.latitude - b.latitude) * metresPerDegree,
    (a.longitude - b.longitude) * metresPerDegree * Math.cos((a.latitude * Math.PI) / 180),
  );
}

function distanceText(metres: number): string {
  if (metres < 1) return 'less than 1 m';
  return metres < 1000 ? `about ${Math.round(metres)} m` : `about ${(metres / 1000).toFixed(1)} km`;
}
