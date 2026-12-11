export const HOME_STYLES = ['gable', 'shed', 'split', 'porch'] as const;
export type HomeStyle = (typeof HOME_STYLES)[number];
export const DEFAULT_HOME_STYLE: HomeStyle = 'gable';

export function readHomeStyle(value: unknown): HomeStyle | undefined {
  return HOME_STYLES.find((style) => style === value);
}
