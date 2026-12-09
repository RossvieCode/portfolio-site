// Approximate location of the visitor, from the headers Vercel adds to every
// request (country code and city). Used only by track.js on the landing page;
// the IP address itself is never read or stored.
module.exports = (req, res) => {
  const h = req.headers;
  const city = h['x-vercel-ip-city'];
  let cityName = null;
  try { cityName = city ? decodeURIComponent(city) : null; } catch (e) { cityName = city || null; }
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({ country: h['x-vercel-ip-country'] || null, city: cityName });
};
