// Runs a list query and returns the shape every list endpoint uses.
export async function paginate(Model, filter, { page, limit }, { sort = { createdAt: -1 }, populate = [] } = {}) {
  const [items, total] = await Promise.all([
    Model.find(filter)
      // _id is a tie-breaker so items never jump between pages.
      .sort({ ...sort, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(populate),
    Model.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
}
