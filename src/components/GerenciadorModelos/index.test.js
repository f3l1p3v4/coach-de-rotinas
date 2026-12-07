import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import GerenciadorModelos from '.';

jest.mock('../ProfilePicker', () => () => null);
jest.mock('../CategoryPicker', () => () => null);
jest.mock('../RecurrenceSelector', () => () => null);

test('saves the selected icon on a task template', () => {
  const onAddTemplate = jest.fn();
  render(<GerenciadorModelos templates={[]} onAddTemplate={onAddTemplate} />);
  fireEvent.click(screen.getByRole('button', { name: 'Criar Novo Modelo' }));
  fireEvent.change(screen.getByPlaceholderText('Ex: Treino de Pernas'), { target: { value: 'Projeto' } });
  fireEvent.click(screen.getByRole('combobox', { name: 'Ícone do modelo' }));
  fireEvent.click(screen.getByRole('option', { name: 'Desenvolvimento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar Modelo' }));
  expect(onAddTemplate).toHaveBeenCalledWith(expect.objectContaining({ text: 'Projeto', icon: 'code' }));
});
