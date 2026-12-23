export default function MovieGridSkeleton({ count = 6, variant = 'movie-grid' }) {
  return <div className={`${variant} movie-grid-skeleton`} role="status" aria-label="Loading movie titles">
    {Array.from({ length: count }, (_, index) => <div className="movie-skeleton" key={index} aria-hidden="true">
      <div className="skeleton-poster shimmer"/><div className="skeleton-title shimmer"/><div className="skeleton-meta shimmer"/>
    </div>)}
    <span className="sr-only">Loading titles</span>
  </div>
}
