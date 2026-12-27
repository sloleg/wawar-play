// True while the shadow maps are drawn. A mesh with these layers casts a shadow and is left out of the picture itself.
export const casting = {on: false}
export const shadowOnly = () => ({mask: 0, test: () => casting.on})
