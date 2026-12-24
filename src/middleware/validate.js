import { ApiError } from '../utils/ApiError.js';

// validate({ body, query, params }) checks each part with its zod schema.
// Parsed (clean) data goes to req.data because Express 5 makes req.query read-only.
// Because only declared fields with declared types survive, tricks like
// { "email": { "$ne": null } } (NoSQL injection) are rejected here.
export const validate = (schemas) => (req, res, next) => {
  req.data = {};
  for (const [part, schema] of Object.entries(schemas)) {
    let input = req[part] ?? {};
    // "?area=" from an empty filter box means "no filter".
    if (part === 'query') {
      input = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== ''));
    }
    const result = schema.safeParse(input);
    if (!result.success) {
      const errors = {};
      for (const issue of result.error.issues) {
        errors[issue.path.join('.') || part] ??= issue.message;
      }
      throw new ApiError(400, 'Validation failed', errors);
    }
    req.data[part] = result.data;
  }
  next();
};
