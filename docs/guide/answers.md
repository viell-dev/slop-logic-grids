# What a solver can do and what Check compares

This guide is for authors. Play takes its tools from what you draw in End, so mostly there is
nothing to set up. Read this if a solver should get other tools or characters, or if Check should be
more or less strict.

## Try your own puzzle

In **Designer**, draw the clues in **Start** and the answer in **End**. Press **Play** (Alt+P) from
either drawing to try it on the same sheet. Start stays in place. The tools on the right come from
what End adds. **Start** and **End** take you back to drawing, with the design and its undo history
intact. Switching to **Player** leaves the design behind and returns to your own puzzle there.

In **Designer**, trying a changed puzzle replaces the previous trial for that design. Deleting the
design removes its trial too. **Undo** in the list brings both back.

## The answer tools

In End, leave nothing selected to see **Answer tools**. For now it covers text in whole cells,
fills, symbols, areas, borders and lines through touching cells. For a loop you can start anywhere,
go either way and draw it in several strokes. If something is missing, click its reason to select
it. Until everything is covered, you can play without checking. The [player
plan](../plans/prototype-23.md#2-how-the-program-knows-what-a-solver-may-do) explains how the tools
are chosen.

To keep a mark just for yourself, select it in End and tick **Leave out of answer**. For example,
you might write the sum beside a row as a check on your drawing. It stays there when you save. Play
ignores it when choosing tools and checking the answer. If you move it or cut it into pieces, the
mark or its pieces stay out. A copy starts in the answer. Press Esc to see **Answer tools** again.
Click the count of marks left out to select the visible ones and untick the box to put them back.

Give any tool a **Name** to use in Play, including in the pictures and the result of Check. Changing
the name keeps your game and leaves the tool free to follow the drawing.

### Write

For **Write**, type the **Characters** together to set the keypad yourself. For example, enter
`1234★` to offer a star even if the answer never uses it. The buttons below show exactly what the
solver will see. A short keypad can give away which digits or letters never occur. **Use characters
from End** goes back to the automatic set. Choose **Length** to allow one character or longer
answers, and **Ignore upper and lower case** to let either case count. **Add Write** offers a keypad
even before you draw an answer. You can play then, but there is nothing to check.

To offer **Grey out used-up digits**, set **Grey out after** in End under **Answer tools**. Choose
how many times each character can appear, including givens. You can still enter a dimmed character.

### Drawing tools

For a drawing tool, set up **Fill**, **Symbol**, **Border** or **Line** as if you were going to
draw. Under **Answer tools**, press **Add to Shade**, for example, to offer that paint without
putting it in End. Press a picture marked **×** to take it off the list. **Use choices from End**
restores the automatic list. You can also add any of these tools or **Divide** to an empty puzzle.

### What Check cares about

Choose what Check cares about. **Shade** can count any colour as filled. **Place** can ignore which
way a symbol points. **Trace** accepts any border look unless you switch that off. **Connect** can
accept any line look and compare either the cells joined or each whole line. **As drawn** follows
the Line tool's setting for each look. If a line has an arrow or bulb at just one end, you can make
its direction count too.

### Where a tool works

Open **Where** under a tool to choose which grids or clue blocks take answers. Keep at least one.
**Shade** and **Place** can work on whole cells or on pieces separated by cuts in Start. **Place**
can also use sides, corners and spots. For **Trace** and **Divide** you can turn off cuts through
cells and still draw half sides. If a change puts an answer out of reach, click the reason to find
it on the sheet. **Use grids from End** and **Use places from End** restore those suggestions
separately.

Open **Marks in Start** under a tool and click a count to outline the marks on the sheet. **Given**
keeps them fixed and counts them in the answer. **Scenery** lets the solver draw over them. For
example, if red squares are clues and the solver can also paint red, change the red paint from
**Given** to **Scenery**. The change applies to every mark with that look on the tool's grids.

Under **Cells by colour**, choose **Left out** to keep a tool out of cells of that colour, or
**Open** to let it use them. For example, leave dark squares out of Write in a sum puzzle. **Auto**
follows the drawing again. These choices are separate for each tool.

### Pictures, loops and areas

In the designer, where colours cover the grid or borders split it, **Play** asks once what matters.
Choose **The colours matter** for a picture, **The loop matters** for a loop, or **It divides the
grid** for areas. Change your choice under **Answer tools** in End. Check the area count there,
especially when two areas touch in one colour. **Area** keeps them separate. **Fill** makes them
one. If an area's edge is undecided in End, Play shows the gap and offers to make one area of the
empty cells. Save after answering so that other people can check their answers too.

## Before you share it

Before sharing, play the puzzle yourself and press **Check**. Save the design and give the solver
the JSON file to open in **Player** on [their own copy](../../README.md#run-it). Your progress stays
in your browser. Anyone who wants to see End can open the same file in **Designer**. If Player says
a puzzle needs a newer version, reload the page or update Logic Grids. Files from earlier prototypes
may be incompatible.
