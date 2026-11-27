import { PanelClose } from '@/components/panel-close';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PlaceCard } from '@/components/place-card';
import { PrototypeSwitcher } from '@/components/place-card-prototype/switcher';
import { VARIANTS, VariantA, VariantB, VariantC, VariantD } from '@/components/place-card-prototype/variants';
import { getPlace } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';

// PROTOTYPE (branch prototype/place-card-style): ?variant=now|A|B|C|D switches the card's look; ?photo=1|0 shows a sample image.
export default async function PlacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ variant?: string; photo?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const place = await getPlace(readerClient(), id);
  if (!place) notFound();

  const variant = VARIANTS.some((v) => v.key === query.variant) ? query.variant! : 'D';
  const photo = query.photo !== '0';
  const today = new Date();

  return (
    <main className={`panel proto-${variant}`}>
      <PanelClose />
      {variant === 'now' && <PlaceCard place={place} today={today} />}
      {variant === 'A' && <VariantA place={place} today={today} photo={photo} />}
      {variant === 'B' && <VariantB place={place} today={today} photo={photo} />}
      {variant === 'C' && <VariantC place={place} today={today} photo={photo} />}
      {variant === 'D' && <VariantD place={place} today={today} photo={photo} />}
      <Suspense>
        <PrototypeSwitcher variants={VARIANTS} current={variant} photo={photo} />
      </Suspense>
    </main>
  );
}
