const img = (id, size = 'w500') => `https://image.tmdb.org/t/p/${size}${id}`

export const movies = [
  { id: 1, title: 'Dune: Part Two', type: 'Movie', year: 2024, rating: '8.5', genre: 'Sci-Fi', duration: '2h 46m', poster: img('/1pdfLvkbY9ohJlCjQH2CZjjYVvJ'), backdrop: img('/xOMo8BRK7PfcJv9JCnx7s5hj0PX', 'w1280'), description: 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.' },
  { id: 2, title: 'The Batman', type: 'Movie', year: 2022, rating: '7.8', genre: 'Action', duration: '2h 56m', poster: img('/74xTEgt7R36Fpooo50r9T25onhq'), description: 'When a sadistic killer leaves behind a trail of clues, Batman is drawn into Gotham’s underworld.' },
  { id: 3, title: 'Interstellar', type: 'Movie', year: 2014, rating: '8.7', genre: 'Sci-Fi', duration: '2h 49m', poster: img('/gEU2QniE6E77NI6lCU6MlxnbvIx'), description: 'A team of explorers travels beyond this galaxy to discover whether mankind has a future among the stars.' },
  { id: 4, title: 'Oppenheimer', type: 'Movie', year: 2023, rating: '8.1', genre: 'Drama', duration: '3h', poster: img('/ptpr0kGAckfQkJeJIt8st5dglvd'), description: 'The story of J. Robert Oppenheimer and his role in the development of the atomic bomb.' },
  { id: 5, title: 'Spider-Man: Across the Spider-Verse', type: 'Movie', year: 2023, rating: '8.6', genre: 'Animation', duration: '2h 20m', poster: img('/8Vt6mWEReuy4Of61Lnj5Xj704m8'), description: 'Miles Morales catapults across the multiverse, where he encounters a team of Spider-People.' },
  { id: 6, title: 'The Dark Knight', type: 'Movie', year: 2008, rating: '9.0', genre: 'Action', duration: '2h 32m', poster: img('/qJ2tW6WMUDux911r6m7haRef0WH'), description: 'Batman faces the Joker, a criminal mastermind who plunges Gotham into chaos.' },
  { id: 7, title: 'Stranger Things', type: 'Series', year: 2016, rating: '8.7', genre: 'Sci-Fi', duration: '4 Seasons', poster: img('/49WJfeN0moxb9IPfGn8AIqMGskD'), description: 'A group of young friends uncover a series of extraordinary mysteries in their small town.' },
  { id: 8, title: 'The Last of Us', type: 'Series', year: 2023, rating: '8.7', genre: 'Drama', duration: '1 Season', poster: img('/uKvVjHNqB5VmOrસાર'), description: 'A hardened survivor escorts a teenage girl across a dangerous post-apocalyptic world.' },
  { id: 9, title: 'Wednesday', type: 'Series', year: 2022, rating: '8.1', genre: 'Mystery', duration: '1 Season', poster: img('/9PFonBhy4cQy7Jz20NpMygczOkv'), description: 'Wednesday Addams investigates a murder spree while navigating life at Nevermore Academy.' },
  { id: 10, title: 'Breaking Bad', type: 'Series', year: 2008, rating: '9.5', genre: 'Drama', duration: '5 Seasons', poster: img('/ggFHVNu6YYI5L9pCfOacjizRGt'), description: 'A chemistry teacher turned criminal builds a dangerous new empire.' },
  { id: 11, title: 'The Queen’s Gambit', type: 'Series', year: 2020, rating: '8.5', genre: 'Drama', duration: 'Limited Series', poster: img('/zU0htwkhNvZem4W2azfX8j7f8t'), description: 'An orphaned chess prodigy struggles with addiction while pursuing greatness.' },
  { id: 12, title: 'Avatar: The Way of Water', type: 'Movie', year: 2022, rating: '7.6', genre: 'Adventure', duration: '3h 12m', poster: img('/t6HIqrRAclMCA60NsSmeqe9RmNV'), description: 'The Sully family seeks refuge with an oceanic clan on Pandora.' }
]

export const hero = movies[0]
export const genres = ['All', 'Action', 'Adventure', 'Animation', 'Drama', 'Mystery', 'Sci-Fi']