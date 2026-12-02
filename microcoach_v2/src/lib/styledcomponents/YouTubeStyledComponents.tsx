import { styled } from '@mui/material/styles';

// Figma (Overview and Frontpage): a 1370x700 embed, rx 32 with a 1px
// inside stroke. Used by the help overlay and the landing page.
// eslint-disable-next-line import/prefer-default-export
export const YouTubeVideo = styled('iframe')(({ theme }) => ({
  display: 'block',
  boxSizing: 'border-box',
  border: `1px solid ${theme.palette.designSystem.foreground.videoStroke}`,
  borderRadius: 32,
  // Centred in the 1370 column: full width at LARGE, the same shape below
  // it. It never shrinks to fit the height; a short window scrolls.
  width: '100%',
  maxWidth: 1370,
  marginLeft: 'auto',
  marginRight: 'auto',
  flexShrink: 0,
  aspectRatio: '1370 / 700',
}));
