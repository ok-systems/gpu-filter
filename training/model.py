"""Tiny sequence classifier; operations have a direct future CPU/WGSL mapping."""
import torch
from torch import nn


class TokenClassifier(nn.Module):
    def __init__(self, vocabulary_size: int, label_count: int):
        super().__init__()
        self.embedding = nn.Embedding(vocabulary_size, 24, padding_idx=0)
        self.conv1 = nn.Conv1d(24, 32, 3, padding=1)
        self.conv2 = nn.Conv1d(32, 32, 3, padding=1)
        self.classifier = nn.Linear(32, label_count)

    def forward(self, ids):
        mask = (ids != 0).unsqueeze(1)
        x = self.embedding(ids).transpose(1, 2)
        # Clear padding after each layer: short queries must be independent of batch width.
        x = torch.relu(self.conv1(x)) * mask
        x = torch.relu(self.conv2(x)) * mask
        return self.classifier(x.transpose(1, 2))
