// One place that turns any thrown error into a JSON response.
// Stack traces are logged on the server but never sent to the client.
export function notFound(req, res) {
  res.status(404).json({ message: 'Route not found' });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // MongoDB duplicate key: a unique index rejected the write.
  if (err.code === 11000) {
    let message = 'This email is already registered';
    // Two unique indexes on bookings: the slot, and one hold per player.
    if (err.keyPattern?.slot) message = 'Someone is holding this slot';
    else if (err.keyPattern?.player) message = 'You already have a slot on hold, try again';
    return res.status(409).json({ message });
  }
  // A value that cannot be converted to the schema type, e.g. a bad ObjectId.
  if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid id or value' });

  const status = err.status || err.statusCode || 500;
  if (status === 500) console.error(err);

  res.status(status).json({
    message: status === 500 ? 'Something went wrong' : err.message,
    ...(err.errors && status < 500 && { errors: err.errors }),
  });
}
