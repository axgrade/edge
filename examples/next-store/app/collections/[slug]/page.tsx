import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductItem } from '../../_components/product-item';
import { collectionProducts, findCollection } from '../../merchandising';
import { pageTitle } from '../../site';

// Rendered on the server for every request (no cache): the products are in the HTML, with no JSON-LD.
export const dynamic = 'force-dynamic';

interface CollectionPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: CollectionPageProps): Promise<Metadata> {
  const collection = findCollection((await params).slug);

  return collection
    ? {
        title: pageTitle(collection.name),
        description: collection.description,
        alternates: { canonical: `/collections/${collection.slug}` },
      }
    : { title: 'Not found' };
}

export default async function CollectionPage({ params }: CollectionPageProps) {
  const collection = findCollection((await params).slug);

  if (!collection) notFound();

  return (
    <section>
      <AxgradeHead path={`/collections/${collection.slug}`} />
      <h1>{collection.name}</h1>
      <p>{collection.description}</p>
      <ul>
        {collectionProducts(collection).map((product) => (
          <ProductItem key={product.slug} product={product} />
        ))}
      </ul>
      <p>
        <a href="/collections">All collections</a>
      </p>
    </section>
  );
}
