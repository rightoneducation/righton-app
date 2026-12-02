import { styled } from '@mui/material/styles';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';

/*
 * The overview video sheet (Figma: Overview). It fills the screen under the
 * app header, which stays visible: the Dialog's fixed root starts below it,
 * so neither the sheet nor the backdrop covers it. The frame draws it cream;
 * it takes the app's own coolWhite instead.
 */
export const FullScreenDialog = styled(Dialog)(({ theme }) => ({
  top: theme.sizing.headerHeight,
  '& .MuiDialog-container': { height: '100%' },
  '& .MuiDialog-paper': {
    position: 'relative',
    margin: 0,
    width: '100%',
    maxWidth: 'none',
    height: '100%',
    maxHeight: 'none',
    borderRadius: 0,
    boxShadow: 'none',
    overflowY: 'auto',
    backgroundColor: theme.palette.designSystem.background.coolWhite,
  },
}));

// Figma: a 48 selectedNavy circle with a white 20px ×, 40 down and 44 in from
// the sheet's corner, on the frame's two-layer drop shadow.
export const SheetCloseButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  top: theme.sizing.space7,
  right: 44,
  zIndex: 1,
  width: theme.sizing.space8,
  height: theme.sizing.space8,
  backgroundColor: theme.palette.designSystem.foreground.selectedNavy,
  color: theme.palette.designSystem.surface.white,
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3), 0 4px 8px 3px rgba(0, 0, 0, 0.15)',
  '&:hover': {
    backgroundColor: theme.palette.designSystem.foreground.selectedNavy,
  },
}));
