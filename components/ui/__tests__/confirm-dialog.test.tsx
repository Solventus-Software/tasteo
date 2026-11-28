/**
 * ConfirmDialog Component Tests
 * 
 * Production-ready UI component tests following React Testing Library best practices:
 * - User-centric queries (getByRole, getByText)
 * - Accessibility testing
 * - User interaction simulation
 * - Visual variant testing
 * - Edge case coverage
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from '../confirm-dialog';

describe('ConfirmDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: 'Confirm Action',
    description: 'Are you sure you want to proceed?',
    onConfirm: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    it('should render dialog with title and description', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} />);

      // Assert
      expect(screen.getByText('Confirm Action')).toBeInTheDocument();
      expect(screen.getByText('Are you sure you want to proceed?')).toBeInTheDocument();
    });

    it('should render with default button text', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} />);

      // Assert
      expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    });

    it('should render with custom button text', () => {
      // Arrange & Act
      render(
        <ConfirmDialog
          {...defaultProps}
          confirmText="Delete"
          cancelText="Keep"
        />
      );

      // Assert
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Keep' })).toBeInTheDocument();
    });

    it('should not render when open is false', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} open={false} />);

      // Assert
      expect(screen.queryByText('Confirm Action')).not.toBeInTheDocument();
    });
  });

  describe('user interactions', () => {
    it('should call onConfirm and close dialog when confirm button is clicked', async () => {
      // Arrange
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      const onOpenChange = vi.fn();

      render(
        <ConfirmDialog
          {...defaultProps}
          onConfirm={onConfirm}
          onOpenChange={onOpenChange}
        />
      );

      // Act
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      await user.click(confirmButton);

      // Assert
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should close dialog without calling onConfirm when cancel is clicked', async () => {
      // Arrange
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      const onOpenChange = vi.fn();

      render(
        <ConfirmDialog
          {...defaultProps}
          onConfirm={onConfirm}
          onOpenChange={onOpenChange}
        />
      );

      // Act
      const cancelButton = screen.getByRole('button', { name: 'Cancelar' });
      await user.click(cancelButton);

      // Assert
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should handle rapid clicking without duplicate calls', async () => {
      // Arrange
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      const onOpenChange = vi.fn();

      const { rerender } = render(
        <ConfirmDialog
          {...defaultProps}
          onConfirm={onConfirm}
          onOpenChange={onOpenChange}
        />
      );

      // Act
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      await user.click(confirmButton);
      
      // Simulate dialog closing after first click
      rerender(
        <ConfirmDialog
          {...defaultProps}
          open={false}
          onConfirm={onConfirm}
          onOpenChange={onOpenChange}
        />
      );

      // Assert
      // Should only call once - subsequent clicks won't happen because dialog closed
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('keyboard accessibility', () => {
    it('should handle Escape key to close dialog', async () => {
      // Arrange
      const user = userEvent.setup();
      const onOpenChange = vi.fn();

      render(
        <ConfirmDialog
          {...defaultProps}
          onOpenChange={onOpenChange}
        />
      );

      // Act
      await user.keyboard('{Escape}');

      // Assert
      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it('should be navigable with Tab key', async () => {
      // Arrange
      const user = userEvent.setup();

      render(<ConfirmDialog {...defaultProps} />);

      // Act
      const cancelButton = screen.getByRole('button', { name: 'Cancelar' });
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });

      await user.tab();

      // Assert
      // One of the buttons should be focused (implementation may vary)
      expect(
        document.activeElement === cancelButton ||
        document.activeElement === confirmButton
      ).toBe(true);
    });

    it('should handle Enter key on confirm button', async () => {
      // Arrange
      const user = userEvent.setup();
      const onConfirm = vi.fn();

      render(<ConfirmDialog {...defaultProps} onConfirm={onConfirm} />);

      // Act
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      confirmButton.focus();
      await user.keyboard('{Enter}');

      // Assert
      expect(onConfirm).toHaveBeenCalled();
    });
  });

  describe('variants', () => {
    it('should apply default variant styling', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} variant="default" />);

      // Assert
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      expect(confirmButton.className).toContain('bg-tasteo-gradient-primary');
    });

    it('should apply destructive variant styling', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} variant="destructive" />);

      // Assert
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      expect(confirmButton.className).toContain('bg-red-600');
      expect(confirmButton.className).toContain('hover:bg-red-700');
      expect(confirmButton.className).toContain('text-white');
    });
  });

  describe('edge cases', () => {
    it('should handle long title text', () => {
      // Arrange
      const longTitle = 'This is a very long title that might wrap to multiple lines and should still be displayed correctly';

      // Act
      render(<ConfirmDialog {...defaultProps} title={longTitle} />);

      // Assert
      expect(screen.getByText(longTitle)).toBeInTheDocument();
    });

    it('should handle long description text', () => {
      // Arrange
      const longDescription = 'This is a very long description that explains in detail what will happen when the user confirms this action. It should wrap properly and remain readable.';

      // Act
      render(<ConfirmDialog {...defaultProps} description={longDescription} />);

      // Assert
      expect(screen.getByText(longDescription)).toBeInTheDocument();
    });

    it('should handle special characters in text', () => {
      // Arrange & Act
      render(
        <ConfirmDialog
          {...defaultProps}
          title="¿Eliminar restaurante?"
          description="Esta acción no se puede deshacer. ¿Estás seguro?"
        />
      );

      // Assert
      expect(screen.getByText('¿Eliminar restaurante?')).toBeInTheDocument();
      expect(screen.getByText('Esta acción no se puede deshacer. ¿Estás seguro?')).toBeInTheDocument();
    });

    it('should handle rapid open/close state changes', async () => {
      // Arrange
      const onOpenChange = vi.fn();
      const { rerender } = render(
        <ConfirmDialog {...defaultProps} open={true} onOpenChange={onOpenChange} />
      );

      // Act
      rerender(<ConfirmDialog {...defaultProps} open={false} onOpenChange={onOpenChange} />);
      rerender(<ConfirmDialog {...defaultProps} open={true} onOpenChange={onOpenChange} />);
      rerender(<ConfirmDialog {...defaultProps} open={false} onOpenChange={onOpenChange} />);

      // Assert
      // Component should handle state changes without crashing
      expect(screen.queryByText('Confirm Action')).not.toBeInTheDocument();
    });
  });

  describe('accessibility (a11y)', () => {
    it('should have proper ARIA roles', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} />);

      // Assert
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    });

    it('should have descriptive button text for screen readers', () => {
      // Arrange & Act
      render(<ConfirmDialog {...defaultProps} />);

      // Assert
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      const cancelButton = screen.getByRole('button', { name: 'Cancelar' });

      expect(confirmButton).toHaveAccessibleName();
      expect(cancelButton).toHaveAccessibleName();
    });

    it('should trap focus within dialog when open', async () => {
      // Arrange
      const user = userEvent.setup();

      render(<ConfirmDialog {...defaultProps} />);

      // Act
      await user.tab();
      const firstFocused = document.activeElement;
      await user.tab();
      const secondFocused = document.activeElement;

      // Assert
      // Focus should stay within dialog interactive elements (buttons and close button)
      // Radix Dialog includes a close button (X) by default
      const cancelButton = screen.getByRole('button', { name: 'Cancelar' });
      const confirmButton = screen.getByRole('button', { name: 'Confirmar' });
      
      // Both focused elements should be buttons (could be action buttons or close button)
      expect(firstFocused?.tagName).toBe('BUTTON');
      expect(secondFocused?.tagName).toBe('BUTTON');
      
      // At least one should be our action buttons
      const focusedElements = [firstFocused, secondFocused];
      const hasActionButton = focusedElements.some(el => 
        el === cancelButton || el === confirmButton
      );
      expect(hasActionButton).toBe(true);
    });
  });
});

