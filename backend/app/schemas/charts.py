from pydantic import BaseModel, Field
from typing import Annotated, Literal

ChartType = Literal[
    "bar", "line", "area", "scatter", "pie",
    "histogram", "box", "violin", "heatmap",
]
Agg = Literal["none", "sum", "mean", "median", "count", "nunique", "min", "max", "std"]
FilterOp = Literal[
    "eq", "ne", "gt", "gte", "lt", "lte",
    "in", "not_in", "contains", "is_null", "not_null",
]
Palette = Literal[
    "Plotly", "D3", "G10", "T10", "Set2", "Pastel", "Bold", "Vivid", "Safe", "Prism",
]
ContinuousScale = Literal[
    "Blues", "Greens", "Reds", "Viridis", "Cividis", "Plasma", "Turbo", "RdBu", "Spectral",
]
HexColor = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Scalar = str | int | float | bool


class Filter(BaseModel):
    column: str
    op: FilterOp
    value: Scalar | list[Scalar] | None = None


class ChartRequest(BaseModel):
    chart_type: ChartType

    # Encodings. For pie, x = slice labels and y = slice values.
    # For box/violin, x = optional grouping and y = the values.
    x: str | None = None
    y: str | None = None
    z: str | None = None  # heatmap cell value
    color: str | None = None
    size: str | None = None
    symbol: str | None = None
    facet_col: str | None = None
    facet_row: str | None = None

    # pandas: shaping the data before plotting
    filters: list[Filter] = Field(default_factory=list, max_length=20)
    agg: Agg = "none"
    time_bucket: Literal["none", "D", "W", "M", "Q", "Y"] = "none"
    dropna: bool = True
    sort_by: Literal["none", "x", "y"] = "none"
    sort_desc: bool = False
    top_n: int | None = Field(None, ge=1, le=500)
    cumulative: bool = False
    rolling_window: int | None = Field(None, ge=2, le=365)

    # plotly: how the chart looks
    title: str | None = Field(None, max_length=200)
    x_label: str | None = Field(None, max_length=100)
    y_label: str | None = Field(None, max_length=100)
    orientation: Literal["v", "h"] = "v"
    barmode: Literal["group", "stack", "relative", "overlay"] = "group"
    nbins: int | None = Field(None, ge=1, le=500)
    histnorm: Literal["none", "percent", "probability", "density", "probability density"] = "none"
    marginal: Literal["none", "histogram", "box", "violin", "rug"] = "none"
    points: Literal["outliers", "suspectedoutliers", "all", "none"] = "outliers"
    notched: bool = False
    line_shape: Literal["linear", "spline", "hv", "vh"] = "linear"
    markers: bool = False
    hole: float = Field(0, ge=0, le=0.9)
    text_auto: bool = False
    log_x: bool = False
    log_y: bool = False
    opacity: float = Field(1, ge=0.1, le=1)
    palette: Palette | None = None
    color_sequence: list[HexColor] | None = Field(None, max_length=24)
    continuous_scale: ContinuousScale = "Blues"
    show_legend: bool = True
    height: int = Field(500, ge=300, le=1200)
