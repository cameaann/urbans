import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PlaceCard } from '@/components/place-card';
import { getPlace } from '@/lib/place-library';
import { readerClient } from '@/lib/supabase-server';

export default async function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const place = await getPlace(readerClient(), id);
  if (!place) notFound();

  return (
    <main className="panel">
      <Link href="/" className="panel-close" aria-label="Close and show the map">
        ×
      </Link>
      <PlaceCard place={place} today={new Date()} />
    </main>
  );
}
