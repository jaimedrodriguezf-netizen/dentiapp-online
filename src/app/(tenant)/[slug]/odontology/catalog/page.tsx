import { getDentalProcedures } from './actions'
import CatalogViewClient from './CatalogViewClient'

interface CatalogPageProps {
  params: Promise<{ slug: string }>
}

export default async function CatalogPage({ params }: CatalogPageProps) {
  const { slug } = await params
  const result = await getDentalProcedures(slug, {
    category: 'all',
    activeOnly: false,
    limit: 200,
  })

  const procedures = result.success ? result.data : []

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <CatalogViewClient slug={slug} initialProcedures={procedures} />
    </div>
  )
}
