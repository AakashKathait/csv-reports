import inspect
import json
import operator
import pandas as pd
import plotly.express as px
from pandas.api.types import (
    is_bool_dtype,
    is_datetime64_any_dtype,
    is_numeric_dtype,
    is_string_dtype,
)
from app.schemas.charts import ChartRequest, Filter

# Raw (unaggregated) charts ship every point to the browser, so cap them
MAX_POINTS = 100_000
MAX_FACETS = 30

# Chart types whose aggregation happens in pandas before plotting;
# histogram and heatmap aggregate inside plotly via histfunc
PANDAS_AGG_TYPES = {"bar", "line", "area", "scatter", "pie"}
HISTFUNC = {"count": "count", "sum": "sum", "mean": "avg", "min": "min", "max": "max"}
COMPARE = {
    "eq": (operator.eq, "=="), "ne": (operator.ne, "!="),
    "gt": (operator.gt, ">"), "gte": (operator.ge, ">="),
    "lt": (operator.lt, "<"), "lte": (operator.le, "<="),
}
FILTER_WORDS = {
    "eq": "is", "ne": "is not", "gt": "is greater than", "gte": "is at least",
    "lt": "is less than", "lte": "is at most", "in": "is any of", "not_in": "is none of",
    "contains": "contains",
}
BUCKET_WORDS = {"D": "day", "W": "week", "M": "month", "Q": "quarter", "Y": "year"}
AGG_WORDS = {
    "sum": "add up", "mean": "average", "median": "take the median of",
    "count": "count the non-empty values of", "nunique": "count the distinct values of",
    "min": "take the minimum of", "max": "take the maximum of", "std": "take the standard deviation of",
}

PANDAS_DOCS = "https://pandas.pydata.org/docs/reference/api/pandas."
PLOTLY_UPDATE_DOCS = "https://plotly.com/python/creating-and-updating-figures/"

# Which builder control each plotly express argument comes from
PX_ARG_SETTINGS = {
    "x": "X axis", "y": "Y axis", "z": "Cell value", "names": "Slices", "values": "Slice size",
    "color": "Color by", "size": "Size by", "symbol": "Marker shape by",
    "facet_col": "Small multiples: columns", "facet_row": "Small multiples: rows",
    "facet_col_wrap": "wrap small multiples after 4",
    "category_orders": "Sort by", "orientation": "Orientation",
    "barmode": "Grouped bars", "text_auto": "Show values on chart",
    "nbins": "Number of bins", "nbinsx": "Number of bins", "nbinsy": "Number of bins",
    "histnorm": "Show bars as", "histfunc": "Combine values with", "cumulative": "Running total",
    "marginal": "Side plot", "marginal_x": "Side plot", "marginal_y": "Side plot",
    "points": "Show points", "notched": "Notched", "box": "draw a box inside each violin",
    "line_shape": "Line shape", "markers": "Show point markers", "hole": "Donut hole",
    "log_x": "Log X", "log_y": "Log Y", "title": "Title", "labels": "Axis labels",
    "height": "Height", "color_discrete_sequence": "Colors",
    "color_continuous_scale": "Color scale", "template": "base theme",
}


class ChartError(ValueError):
    """A problem with the chart options that the user can fix; shown to them as-is."""


class CodeLog:
    """
    Records the pandas/plotly code for each step as it runs, so the builder
    can show learners exactly what produced their chart.
    """

    def __init__(self):
        self.steps: list[dict] = []

    def add(self, lib: str, setting: str, summary: str, code: str, docs: str) -> None:
        self.steps.append(
            {"lib": lib, "setting": setting, "summary": summary, "code": code, "docs": docs}
        )


def _py(value) -> str:
    """Formats a value as Python source."""
    if value is None or isinstance(value, bool):
        return repr(value)
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, pd.Timestamp):
        text = value.strftime("%Y-%m-%d") if value == value.normalize() else str(value)
        return f"pd.Timestamp({_py(text)})"
    if isinstance(value, (list, tuple)):
        return "[" + ", ".join(_py(v) for v in value) + "]"
    if isinstance(value, dict):
        return "{" + ", ".join(f"{_py(k)}: {_py(v)}" for k, v in value.items()) + "}"
    return repr(value)


def _col(name: str) -> str:
    return f"df[{_py(name)}]"


def _keys(keys: list[str]) -> str:
    """groupby takes one column name, or a list for several."""
    return _py(keys[0]) if len(keys) == 1 else _py(keys)


def _words(keys: list[str]) -> str:
    return " and ".join(keys)


def build_chart(df: pd.DataFrame, req: ChartRequest, meta: dict) -> tuple[str, dict, list[dict]]:
    """
    Shapes the data with pandas, then draws it with plotly express.

    Returns:
        The figure as a JSON string, info about what was plotted, and the
        code for each step.
    """
    _check_request(df, req)
    total_rows = len(df)
    log = CodeLog()
    _log_load(log, meta)

    df = _apply_filters(df, req.filters, log)
    if req.time_bucket != "none" and req.x:
        df = _bucket_time(df, req, log)

    used = _used_columns(req)
    if req.dropna and used:
        df = df.dropna(subset=used)
        log.add(
            "pandas", "Skip rows with empty values",
            f"Drop rows that are empty in any column this chart uses ({len(df):,} rows left).",
            f"df = df.dropna(subset={_py(used)})",
            PANDAS_DOCS + "DataFrame.dropna.html",
        )
    if df.empty:
        raise ChartError("No rows left to plot. Try loosening the filters.")

    x, y = req.x, req.y
    aggregated = req.chart_type in PANDAS_AGG_TYPES and req.agg != "none"
    if aggregated:
        df, y = _aggregate(df, req, log)

    sampled = False
    if not aggregated and len(df) > MAX_POINTS:
        df = df.sample(MAX_POINTS, random_state=0)
        sampled = True
        log.add(
            "pandas", "Sampling (automatic)",
            f"Too many rows to draw quickly, so plot a random {MAX_POINTS:,}. "
            "random_state makes it pick the same rows every time.",
            f"df = df.sample({MAX_POINTS:_}, random_state=0)",
            PANDAS_DOCS + "DataFrame.sample.html",
        )

    if req.top_n and x:
        df = _top_n(df, req, x, y, req.chart_type in PANDAS_AGG_TYPES, log)

    if (req.cumulative or req.rolling_window) and req.chart_type in {"bar", "line", "area", "scatter"}:
        df = _running(df, req, x, y, log)

    order_expr = None
    category_orders = {}
    if req.sort_by != "none" and x and req.chart_type in PANDAS_AGG_TYPES:
        df, category_orders, order_expr = _sort(df, req, x, y, log)

    fig = _plot(df, req, x, y, category_orders, order_expr, log)
    info = {"rows": len(df), "total_rows": total_rows, "sampled": sampled}
    return fig.to_json(), info, log.steps


def _log_load(log: CodeLog, meta: dict) -> None:
    source = meta.get("source", {})
    filename = source.get("filename") or "your_file.csv"
    encoding = source.get("encoding")
    # utf-8-sig is plain UTF-8 that pandas already reads, BOM included
    args = _py(filename) + (f", encoding={_py(encoding)}" if encoding not in (None, "utf-8-sig") else "")
    code = [
        "import pandas as pd",
        "import plotly.express as px",
        "",
        f"df = pd.read_csv({args})",
    ]
    summary = "Read the CSV into a DataFrame."
    if encoding not in (None, "utf-8-sig"):
        summary += f" The file isn't UTF-8, so pandas needs encoding={encoding!r} to read it."
    log.add("pandas", "Upload", summary, "\n".join(code), PANDAS_DOCS + "read_csv.html")

    conversions = source.get("conversions") or []
    if not conversions:
        return
    lines = []
    for c in conversions:
        col = _col(c["column"])
        if c["to"] == "number":
            if c.get("thousands"):
                lines += [f'# "1,299" is text in the CSV; drop the commas, then convert',
                          f'{col} = pd.to_numeric({col}.str.replace(",", ""))']
            else:
                lines.append(f"{col} = pd.to_numeric({col}.str.strip())")
        elif c.get("dayfirst") and c.get("has_iso"):
            lines += [
                "# Mixed formats: dayfirst would also flip 2026-09-01 to 9 Jan,",
                "# so parse year-first dates separately from dd/mm/yyyy ones",
                f'iso = {col}.str.match(r"\\d{{4}}-", na=False)',
                f"{col} = pd.concat([",
                f'    pd.to_datetime(df.loc[iso, {_py(c["column"])}], format="ISO8601"),',
                f'    pd.to_datetime(df.loc[~iso, {_py(c["column"])}], format="mixed", dayfirst=True),',
                "])",
            ]
        elif c.get("dayfirst"):
            lines.append(f'{col} = pd.to_datetime({col}, format="mixed", dayfirst=True)')
        else:
            lines.append(f'{col} = pd.to_datetime({col}, format="mixed")')
    names = ", ".join(c["column"] for c in conversions)
    log.add(
        "pandas", "Upload",
        f"read_csv leaves numbers with commas and dates as text. The app converted {names} "
        "so they can be summed, averaged and grouped by date.",
        "\n".join(lines),
        PANDAS_DOCS + "to_datetime.html",
    )


def _used_columns(req: ChartRequest) -> list[str]:
    cols = [req.x, req.y, req.z, req.color, req.size, req.symbol, req.facet_col, req.facet_row]
    return list(dict.fromkeys(c for c in cols if c))


def _check_request(df: pd.DataFrame, req: ChartRequest) -> None:
    for col in _used_columns(req) + [f.column for f in req.filters]:
        if col not in df.columns:
            raise ChartError(f"Column '{col}' doesn't exist in this dataset.")

    t = req.chart_type
    if t in {"box", "violin"}:
        if not req.y:
            raise ChartError("Choose a column of values to plot.")
    elif not req.x:
        raise ChartError("Choose a column for the X axis.")

    if t == "heatmap" and not req.y:
        raise ChartError("Choose a column for the Y axis.")
    if t in PANDAS_AGG_TYPES and not req.y:
        if req.agg == "none":
            raise ChartError("Choose a Y column, or set aggregation to Count to count rows.")
        if req.agg != "count":
            raise ChartError(f"Choose a Y column to take the {req.agg} of.")
    if t in {"histogram", "heatmap"} and req.agg not in HISTFUNC and req.agg != "none":
        raise ChartError("This chart supports count, sum, mean, min and max.")
    if req.size and req.agg != "none" and t in PANDAS_AGG_TYPES:
        raise ChartError("Size can't be combined with aggregation.")

    for facet in (req.facet_col, req.facet_row):
        if facet and df[facet].nunique() > MAX_FACETS:
            raise ChartError(
                f"'{facet}' has {df[facet].nunique()} values; facets need {MAX_FACETS} or fewer."
            )


def _coerce(series: pd.Series, value, column: str):
    """Converts a filter value from the request to the column's type."""
    if value is None or value == "":
        raise ChartError(f"The filter on '{column}' needs a value.")
    try:
        if is_bool_dtype(series):
            return str(value).lower() in {"true", "1", "yes"}
        if is_numeric_dtype(series):
            return float(value)
        if is_datetime64_any_dtype(series):
            return pd.Timestamp(value)
    except (TypeError, ValueError):
        raise ChartError(f"'{value}' isn't a valid value for '{column}'.")
    return str(value)


def _apply_filters(df: pd.DataFrame, filters: list[Filter], log: CodeLog) -> pd.DataFrame:
    for f in filters:
        s = df[f.column]
        col = _col(f.column)
        if f.op == "is_null":
            mask, expr, docs = s.isna(), f"{col}.isna()", "Series.isna.html"
            summary = f"Keep rows where {f.column} is empty"
        elif f.op == "not_null":
            mask, expr, docs = s.notna(), f"{col}.notna()", "Series.notna.html"
            summary = f"Keep rows where {f.column} is not empty"
        elif f.op == "contains":
            text = str(f.value or "")
            # .str only works on text columns
            as_text = col if is_string_dtype(s) else f"{col}.astype(str)"
            mask = s.astype("str").str.contains(text, case=False, regex=False, na=False)
            expr = f"{as_text}.str.contains({_py(text)}, case=False, regex=False, na=False)"
            docs = "Series.str.contains.html"
            summary = f"Keep rows where {f.column} contains “{text}” (ignoring case)"
        elif f.op in {"in", "not_in"}:
            values = [_coerce(s, v, f.column) for v in (f.value if isinstance(f.value, list) else [f.value])]
            mask = s.isin(values)
            expr = f"{col}.isin({_py(values)})"
            if f.op == "not_in":
                mask, expr = ~mask, "~" + expr
            docs = "Series.isin.html"
            summary = f"Keep rows where {f.column} {FILTER_WORDS[f.op]} {', '.join(map(str, f.value if isinstance(f.value, list) else [f.value]))}"
        else:
            fn, symbol = COMPARE[f.op]
            value = _coerce(s, f.value, f.column)
            try:
                mask = fn(s, value)
            except TypeError:
                raise ChartError(f"Can't compare '{f.column}' with '{f.value}'.")
            expr = f"{col} {symbol} {_py(value)}"
            docs = None
            summary = f"Keep rows where {f.column} {FILTER_WORDS[f.op]} {f.value}"
        df = df[mask.fillna(False)]
        log.add(
            "pandas", "Filter",
            f"{summary} ({len(df):,} rows left). The condition makes a True/False value per row, "
            "and df[...] keeps the True rows.",
            f"df = df[{expr}]",
            PANDAS_DOCS + docs if docs else "https://pandas.pydata.org/docs/user_guide/indexing.html#boolean-indexing",
        )
    return df


def _bucket_time(df: pd.DataFrame, req: ChartRequest, log: CodeLog) -> pd.DataFrame:
    if not is_datetime64_any_dtype(df[req.x]):
        raise ChartError(f"Grouping by time needs a date column on the X axis; '{req.x}' isn't one.")
    # Floor each timestamp to the start of its day/week/month/quarter/year
    bucketed = df[req.x].dt.to_period(req.time_bucket).dt.to_timestamp()
    word = BUCKET_WORDS[req.time_bucket]
    log.add(
        "pandas", "Group dates by",
        f"Round each {req.x} down to the start of its {word}, so rows from the same {word} "
        "share one value and can be grouped together.",
        f"{_col(req.x)} = {_col(req.x)}.dt.to_period({_py(req.time_bucket)}).dt.to_timestamp()",
        PANDAS_DOCS + "Series.dt.to_period.html",
    )
    return df.assign(**{req.x: bucketed})


def _aggregate(df: pd.DataFrame, req: ChartRequest, log: CodeLog) -> tuple[pd.DataFrame, str]:
    keys = [c for c in dict.fromkeys([req.x, req.color, req.symbol, req.facet_col, req.facet_row]) if c]
    keys = [k for k in keys if k != req.y]
    if not keys:
        raise ChartError("X and Y need to be different columns to aggregate.")
    # dropna=False keeps a group for empty values when the user wants them
    extra = "" if req.dropna else ", dropna=False"
    grouped = df.groupby(keys, sort=False, dropna=req.dropna)
    group_code = f"df.groupby({_keys(keys)}, sort=False{extra})"

    if req.agg == "count" and not req.y:
        name = "count" if "count" not in df.columns else "row count"
        result = grouped.size().reset_index(name=name)
        log.add(
            "pandas", "Aggregation",
            f"Group rows by {_words(keys)} and count the rows in each group "
            f"({len(result):,} groups). reset_index turns the groups back into columns for plotly.",
            f"df = {group_code}.size().reset_index(name={_py(name)})",
            PANDAS_DOCS + "DataFrame.groupby.html",
        )
        return result, name

    try:
        result = grouped[req.y].agg(req.agg).reset_index()
    except TypeError:
        raise ChartError(f"Can't take the {req.agg} of '{req.y}' because it isn't numeric.")
    log.add(
        "pandas", "Aggregation",
        f"Group rows by {_words(keys)}, then {AGG_WORDS[req.agg]} {req.y} in each group "
        f"({len(result):,} groups). reset_index turns the groups back into columns for plotly.",
        f"df = {group_code}[{_py(req.y)}].{req.agg}().reset_index()",
        PANDAS_DOCS + "DataFrame.groupby.html",
    )
    return result, req.y


def _top_n(df: pd.DataFrame, req: ChartRequest, x: str, y: str | None, by_total: bool, log: CodeLog) -> pd.DataFrame:
    if by_total and y and is_numeric_dtype(df[y]):
        totals = df.groupby(x)[y].sum()
        totals_code = f"df.groupby({_py(x)})[{_py(y)}].sum()"
        ranked = f"total {y}"
    else:
        totals = df[x].value_counts()
        totals_code = f"{_col(x)}.value_counts()"
        ranked = "number of rows"
    keep = totals.nlargest(req.top_n).index
    df = df[df[x].isin(keep)]
    log.add(
        "pandas", "Only the top N",
        f"Rank each {x} by {ranked}, keep the {req.top_n} largest, then keep only their rows.",
        f"top = {totals_code}.nlargest({req.top_n}).index\ndf = df[{_col(x)}.isin(top)]",
        PANDAS_DOCS + "Series.nlargest.html",
    )
    return df


def _running(df: pd.DataFrame, req: ChartRequest, x: str, y: str | None, log: CodeLog) -> pd.DataFrame:
    if not y or not is_numeric_dtype(df[y]):
        raise ChartError("Cumulative and rolling values need a numeric Y column.")

    # Running values only make sense in X order; each colored/faceted line
    # gets its own running total
    df = df.sort_values(x)
    keys = [c for c in dict.fromkeys((req.color, req.symbol, req.facet_col, req.facet_row)) if c and c != y]
    extra = "" if req.dropna else ", dropna=False"
    target = f"df.groupby({_keys(keys)}{extra})[{_py(y)}]" if keys else _col(y)
    per = f" separately for each {_words(keys)}" if keys else ""
    sort_code = f"df = df.sort_values({_py(x)})\n"

    if req.cumulative:
        values = df.groupby(keys, dropna=req.dropna)[y].cumsum() if keys else df[y].cumsum()
        df = df.assign(**{y: values})
        log.add(
            "pandas", "Running total (cumulative)",
            f"Sort by {x}, then replace each {y} with the total so far{per}.",
            f"{sort_code}{_col(y)} = {target}.cumsum()",
            PANDAS_DOCS + "Series.cumsum.html",
        )
        sort_code = ""

    if req.rolling_window:
        w = req.rolling_window
        if keys:
            values = df.groupby(keys, dropna=req.dropna)[y].transform(lambda s: s.rolling(w, min_periods=1).mean())
            code = f"{_col(y)} = {target}.transform(\n    lambda s: s.rolling({w}, min_periods=1).mean()\n)"
        else:
            values = df[y].rolling(w, min_periods=1).mean()
            code = f"{_col(y)} = {_col(y)}.rolling({w}, min_periods=1).mean()"
        df = df.assign(**{y: values})
        log.add(
            "pandas", "Rolling average window",
            f"Replace each {y} with the average of it and the {w - 1} before it{per}, "
            "which smooths out spikes. min_periods=1 keeps the first few points.",
            f"{sort_code}{code}",
            PANDAS_DOCS + "Series.rolling.html",
        )
    return df


def _sort(df: pd.DataFrame, req: ChartRequest, x: str, y: str | None, log: CodeLog) -> tuple[pd.DataFrame, dict, str | None]:
    ascending = not req.sort_desc
    categorical = not (is_numeric_dtype(df[x]) or is_datetime64_any_dtype(df[x]))
    asc = "" if ascending else ", ascending=False"
    direction = "largest first" if req.sort_desc else "smallest first"

    if req.sort_by == "y" and y and is_numeric_dtype(df[y]):
        df = df.sort_values(y, ascending=ascending)
        code = f"df = df.sort_values({_py(y)}{asc})"
        summary = f"Sort rows by {y}, {direction}."
        if categorical:
            # Order categories by their total, so stacked/grouped bars sort as a whole
            order = df.groupby(x)[y].sum().sort_values(ascending=ascending).index.tolist()
            code += f"\norder = df.groupby({_py(x)})[{_py(y)}].sum().sort_values({asc.lstrip(', ')}).index.tolist()"
            summary += f" Plotly draws categories in the order they appear, so also rank each {x} by its total and pass that order to plotly."
    else:
        df = df.sort_values(x, ascending=ascending)
        order = df[x].unique().tolist()
        code = f"df = df.sort_values({_py(x)}{asc})"
        summary = f"Sort rows by {x}, {direction}."
        if categorical:
            code += f"\norder = {_col(x)}.unique().tolist()"

    log.add("pandas", "Sort by", summary, code, PANDAS_DOCS + "DataFrame.sort_values.html")
    if not categorical:
        return df, {}, None
    return df, {x: order}, f"{{{_py(x)}: order}}"


def _call(fn, log: CodeLog, summary: str, notes: dict[str, str], exprs: dict[str, str], **kwargs):
    """
    Calls a plotly express function with only the arguments it accepts, so
    options shared across chart types (e.g. color scales) can be passed to
    all of them. Logs the call, listing only arguments that differ from
    plotly's defaults, each labelled with the builder control it came from.
    """
    params = inspect.signature(fn).parameters
    used = {k: v for k, v in kwargs.items() if k in params}
    fig = fn(**used)

    lines = ["    df,"]
    for name, value in used.items():
        if name == "data_frame" or value is None or value == {} or value == params[name].default:
            continue
        setting = notes.get(name) or PX_ARG_SETTINGS.get(name)
        comment = f"  # {setting}" if setting else ""
        lines.append(f"    {name}={exprs.get(name) or _py(value)},{comment}")
    code = f"fig = px.{fn.__name__}(\n" + "\n".join(lines) + "\n)"
    log.add(
        "plotly", "Chart type & style", summary, code,
        f"https://plotly.com/python-api-reference/generated/plotly.express.{fn.__name__}.html",
    )
    return fig


def _plot(
    df: pd.DataFrame,
    req: ChartRequest,
    x: str | None,
    y: str | None,
    category_orders: dict,
    order_expr: str | None,
    log: CodeLog,
):
    t = req.chart_type
    horizontal = req.orientation == "h" and t in {"bar", "histogram", "box", "violin"}
    # Horizontal charts put the category on the Y axis; plotly wants the
    # columns swapped and orientation set
    px_x, px_y = (y, x) if horizontal else (x, y)
    notes = {"x": "Y axis (swapped: horizontal)", "y": "X axis (swapped: horizontal)"} if horizontal else {}
    exprs = {"category_orders": order_expr} if order_expr else {}

    labels = {}
    if req.x_label and x:
        labels[x] = req.x_label
    if req.y_label and y:
        labels[y] = req.y_label

    if req.color_sequence:
        colors = req.color_sequence
        notes["color_discrete_sequence"] = "Colors (app theme)"
    elif req.palette:
        colors = getattr(px.colors.qualitative, req.palette)
        exprs["color_discrete_sequence"] = f"px.colors.qualitative.{req.palette}"
    else:
        colors = None

    common = dict(
        data_frame=df,
        title=req.title or None,
        labels=labels,
        height=req.height,
        facet_col=req.facet_col,
        facet_row=req.facet_row,
        category_orders=category_orders,
        color_discrete_sequence=colors,
        template="plotly_white",
    )
    if req.facet_col and not req.facet_row:
        common["facet_col_wrap"] = 4
    axes = dict(log_x=req.log_x, log_y=req.log_y)
    # A color scale only applies when color comes from numbers (or on a heatmap)
    numeric_color = req.color is not None and is_numeric_dtype(df[req.color])
    color = dict(color=req.color, color_continuous_scale=req.continuous_scale if numeric_color else None)
    orientation = dict(orientation="h") if horizontal else {}
    summary = (
        "Plotly express draws the chart from the DataFrame. Each argument is a column name "
        "or a setting; the comments show which builder control set it."
    )
    call = lambda fn, **kw: _call(fn, log, summary, notes, exprs, **kw)  # noqa: E731

    if t == "bar":
        # barmode only matters when color splits each bar into several; leave
        # it out otherwise so plotly's default applies (and the code stays short)
        barmode = dict(barmode=req.barmode) if req.color else {}
        fig = call(px.bar, x=px_x, y=px_y, text_auto=req.text_auto, **barmode,
                   **orientation, **color, **axes, **common)
    elif t == "line":
        fig = call(px.line, x=x, y=y, symbol=req.symbol, markers=req.markers,
                   line_shape=req.line_shape, **color, **axes, **common)
    elif t == "area":
        fig = call(px.area, x=x, y=y, markers=req.markers, line_shape=req.line_shape,
                   **color, **axes, **common)
    elif t == "scatter":
        size = req.size
        if size:
            if not is_numeric_dtype(df[size]):
                raise ChartError(f"Size needs a numeric column; '{size}' isn't one.")
            if (df[size] < 0).any():
                raise ChartError(f"Size can't use '{size}' because it has negative values.")
            if df[size].isna().any():
                df = common["data_frame"] = df.assign(**{size: df[size].fillna(0)})
                log.add(
                    "pandas", "Size by",
                    f"Plotly can't size a point by an empty value, so treat empty {size} as 0.",
                    f"{_col(size)} = {_col(size)}.fillna(0)",
                    PANDAS_DOCS + "Series.fillna.html",
                )
        marginal = None if req.marginal == "none" else req.marginal
        fig = call(px.scatter, x=x, y=y, size=size, symbol=req.symbol,
                   marginal_x=marginal, marginal_y=marginal,
                   **color, **axes, **common)
    elif t == "pie":
        fig = call(px.pie, names=x, values=y, hole=req.hole, **common)
        if req.text_auto:
            fig.update_traces(textinfo="label+percent")
            log.add("plotly", "Show labels on slices", "Label each slice with its name and percentage.",
                    'fig.update_traces(textinfo="label+percent")', PLOTLY_UPDATE_DOCS)
    elif t == "histogram":
        histfunc = HISTFUNC[req.agg] if (req.y and req.agg != "none") else None
        fig = call(px.histogram,
                   x=px_x, y=px_y, nbins=req.nbins, histfunc=histfunc,
                   histnorm=None if req.histnorm == "none" else req.histnorm,
                   barmode=req.barmode, cumulative=req.cumulative, text_auto=req.text_auto,
                   marginal=None if req.marginal == "none" else req.marginal,
                   **orientation, **color, **axes, **common)
    elif t == "box":
        fig = call(px.box, x=px_x, y=px_y, points=False if req.points == "none" else req.points,
                   notched=req.notched, **orientation, **color, **axes, **common)
    elif t == "violin":
        fig = call(px.violin, x=px_x, y=px_y, box=True,
                   points=False if req.points == "none" else req.points,
                   **orientation, **color, **axes, **common)
    elif t == "heatmap":
        histfunc = HISTFUNC[req.agg] if (req.z and req.agg != "none") else "count"
        fig = call(px.density_heatmap,
                   x=x, y=y, z=req.z, histfunc=histfunc, nbinsx=req.nbins, nbinsy=req.nbins,
                   text_auto=req.text_auto, color_continuous_scale=req.continuous_scale,
                   **common)
    else:
        raise ChartError(f"Unknown chart type '{t}'.")

    if req.opacity < 1:
        fig.update_traces(opacity=req.opacity)
        log.add("plotly", "Opacity", "Make every mark partly see-through, so overlapping points show.",
                f"fig.update_traces(opacity={_py(req.opacity)})", PLOTLY_UPDATE_DOCS)
    if not req.show_legend:
        log.add("plotly", "Show legend", "Hide the legend.",
                "fig.update_layout(showlegend=False)", PLOTLY_UPDATE_DOCS)
    fig.update_layout(
        showlegend=req.show_legend,
        margin=dict(l=48, r=24, t=64 if req.title else 32, b=48),
    )
    return fig
