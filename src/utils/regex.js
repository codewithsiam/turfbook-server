// Makes user text safe inside a RegExp, so "(a+)+" is searched literally.
export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
