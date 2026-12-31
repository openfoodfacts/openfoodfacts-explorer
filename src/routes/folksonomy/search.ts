const clean = (value: string) => value.toLowerCase().replaceAll('_', ' ');

export const matchesSearch = (name: string, query: string) => clean(name).includes(clean(query));
