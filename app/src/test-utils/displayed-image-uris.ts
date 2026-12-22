type HostJson = {
  props?: Record<string, unknown>;
  children?: (HostJson | string)[] | null;
};

/**
 * Returns the URI of every image a render is displaying, by walking the host
 * tree from `screen.toJSON()` for elements with a `source` prop. Lets tests
 * assert "this quote shows this image" without depending on which native
 * component expo-image renders to.
 */
export function displayedImageUris(tree: HostJson | HostJson[] | null): string[] {
  const uris: string[] = [];

  const visit = (node: HostJson | string) => {
    if (typeof node === 'string') return;

    for (const source of ([] as unknown[]).concat(node.props?.source ?? [])) {
      const uri = (source as { uri?: unknown } | null)?.uri;
      if (typeof uri === 'string') uris.push(uri);
    }
    node.children?.forEach(visit);
  };

  if (tree) {
    (Array.isArray(tree) ? tree : [tree]).forEach(visit);
  }
  return uris;
}
